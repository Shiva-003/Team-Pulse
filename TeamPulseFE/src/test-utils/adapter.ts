import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

export interface FakeReply {
  status: number;
  data?: unknown;
}
export type FakeHandler = (
  config: InternalAxiosRequestConfig,
) => FakeReply | Promise<FakeReply> | 'network-error';

/** An axios adapter that answers from a function instead of the network. */
export function fakeAdapter(handler: FakeHandler): AxiosAdapter {
  return async (config) => {
    const reply = await handler(config);
    if (reply === 'network-error') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const response = { data: reply.data, status: reply.status, statusText: '', headers: {}, config };
    if (reply.status >= 200 && reply.status < 300) return response;
    throw new AxiosError(
      `Request failed with status code ${reply.status}`,
      'ERR_BAD_REQUEST',
      config,
      null,
      response,
    );
  };
}

export const ok = <T>(data: T, status = 200): FakeReply => ({ status, data: { success: true, data } });
export const fail = (status: number, code: string, message: string): FakeReply => ({
  status,
  data: { success: false, error: { code, message } },
});
