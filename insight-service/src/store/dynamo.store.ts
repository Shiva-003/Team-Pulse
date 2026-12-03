import { CreateTableCommand, DescribeTableCommand, DynamoDBClient, ResourceNotFoundException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { config } from '../config';
import { ACTIVITY_TYPES, type ActivityType } from '../types/domain';
import type { ActivityInput, AggregateStore, DayPoint, TeamAggregate, UserAggregate } from './types';

// One table (pk, sk):
//   USER#<user>  ACT#<date>#<eventId>         one per completion (guards against duplicates)
//   USER#<user>  DAY#<date>                   the user's daily counters
//   TEAM#<team>  DAY#<date>                   team daily counters (counts only)
//   TEAM#<team>  MEMBER#<date>#<type>#<user>  only used to count distinct contributors
// MEMBER items are never returned to callers, only counted.
type Doc = Pick<DynamoDBDocumentClient, 'send'>;

const TYPE_ATTR = (t: ActivityType) => `t_${t}`;

export class DynamoAggregateStore implements AggregateStore {
  constructor(
    private readonly doc: Doc,
    private readonly table: string = config.DYNAMODB_TABLE,
  ) {}

  async recordActivity(a: ActivityInput): Promise<boolean> {
    const add = (pk: string, sk: string) => ({
      Update: {
        TableName: this.table,
        Key: { pk, sk },
        UpdateExpression: 'ADD c :one, #t :one',
        ExpressionAttributeNames: { '#t': TYPE_ATTR(a.activityType) },
        ExpressionAttributeValues: { ':one': 1 },
      },
    });

    type Put = { Put: { TableName: string; Item: Record<string, unknown>; ConditionExpression?: string } };
    const items: Array<ReturnType<typeof add> | Put> = [
      {
        Put: {
          TableName: this.table,
          Item: { pk: `USER#${a.userId}`, sk: `ACT#${a.completedOn}#${a.eventId}`, t: a.activityType },
          ConditionExpression: 'attribute_not_exists(pk)',
        },
      },
      add(`USER#${a.userId}`, `DAY#${a.completedOn}`),
    ];
    for (const teamId of a.teamIds) {
      items.push(add(`TEAM#${teamId}`, `DAY#${a.completedOn}`));
      items.push({
        Put: {
          TableName: this.table,
          Item: { pk: `TEAM#${teamId}`, sk: `MEMBER#${a.completedOn}#${a.activityType}#${a.userId}` },
        },
      });
    }

    try {
      await this.doc.send(new TransactWriteCommand({ TransactItems: items }));
      return true;
    } catch (err) {
      // the guard item exists, so this event was already recorded
      const reasons = (err as { CancellationReasons?: Array<{ Code?: string }> }).CancellationReasons;
      if ((err as { name?: string }).name === 'TransactionCanceledException' && reasons?.[0]?.Code === 'ConditionalCheckFailed') {
        return false;
      }
      throw err;
    }
  }

  private async queryAll(pk: string, from: string, to: string): Promise<Array<Record<string, unknown>>> {
    const items: Array<Record<string, unknown>> = [];
    let key: Record<string, unknown> | undefined;
    do {
      const out = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :pk AND sk BETWEEN :a AND :b',
          ExpressionAttributeValues: { ':pk': pk, ':a': from, ':b': to },
          ExclusiveStartKey: key,
        }),
      );
      items.push(...((out.Items as Array<Record<string, unknown>> | undefined) ?? []));
      key = out.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (key);
    return items;
  }

  private toDays(items: Array<Record<string, unknown>>, type?: ActivityType): DayPoint[] {
    const days: DayPoint[] = [];
    for (const it of items) {
      const byType: DayPoint['byType'] = {};
      for (const t of ACTIVITY_TYPES) {
        const n = it[TYPE_ATTR(t)];
        if (typeof n === 'number' && n > 0) byType[t] = n;
      }
      const completions = type ? (byType[type] ?? 0) : Number(it.c ?? 0);
      if (completions > 0) {
        days.push({ date: String(it.sk).slice('DAY#'.length), completions, byType: type ? { [type]: completions } : byType });
      }
    }
    return days.sort((x, y) => x.date.localeCompare(y.date));
  }

  async getTeamAggregate(teamId: string, from: string, to: string, type?: ActivityType): Promise<TeamAggregate> {
    const pk = `TEAM#${teamId}`;
    const [dayItems, memberItems] = await Promise.all([
      this.queryAll(pk, `DAY#${from}`, `DAY#${to}`),
      this.queryAll(pk, `MEMBER#${from}`, `MEMBER#${to}#￿`),
    ]);
    const contributors = new Set<string>();
    for (const m of memberItems) {
      const [, , t, user] = String(m.sk).split('#'); // MEMBER#date#type#user
      if (!type || t === type) contributors.add(user!);
    }
    return { days: this.toDays(dayItems, type), contributors: contributors.size };
  }

  async getUserAggregate(userId: string, from: string, to: string, type?: ActivityType): Promise<UserAggregate> {
    return { days: this.toDays(await this.queryAll(`USER#${userId}`, `DAY#${from}`, `DAY#${to}`), type) };
  }
}

// local dev only: create the table in DynamoDB Local (in AWS it is created by hand)
export async function ensureLocalTable(table: string = config.DYNAMODB_TABLE): Promise<void> {
  if (!config.DYNAMODB_ENDPOINT) return;
  const client = new DynamoDBClient(clientOptions());
  try {
    await client.send(new DescribeTableCommand({ TableName: table }));
  } catch (err) {
    if (!(err instanceof ResourceNotFoundException)) throw err;
    await client.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [
          { AttributeName: 'pk', AttributeType: 'S' },
          { AttributeName: 'sk', AttributeType: 'S' },
        ],
        KeySchema: [
          { AttributeName: 'pk', KeyType: 'HASH' },
          { AttributeName: 'sk', KeyType: 'RANGE' },
        ],
      }),
    );
  }
}

function clientOptions() {
  return {
    region: config.AWS_REGION,
    ...(config.DYNAMODB_ENDPOINT
      ? { endpoint: config.DYNAMODB_ENDPOINT, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }
      : {}),
  };
}

export function createDynamoStore(): DynamoAggregateStore {
  return new DynamoAggregateStore(DynamoDBDocumentClient.from(new DynamoDBClient(clientOptions())));
}
