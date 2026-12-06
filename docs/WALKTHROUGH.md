# User walkthrough

**The story:** *Priya* joins the company. An admin creates her account. She signs in, sets up two habits, marks them
done, misses one day on purpose, looks at her analytics, and then opens **Recommendations**, where TeamPulse suggests
the best time to be reminded and she accepts it.

> **No self-registration.** Accounts are created by an admin (or seeded), because TeamPulse is an internal company
> tool. "Registers" in this story means *the admin creates the account*.

Before you start: Docker stack running and `npm run seed` done ([`SETUP_GUIDE.md`](../SETUP_GUIDE.md)), and the web
app open at http://localhost:5173. Demo password for seeded users: `ChangeMe123!`.

---

## Step 1. The admin creates the account

Sign in as `admin@teampulse.local`, open **Admin**, press **New user**, fill in email, full name, role and a
temporary password.

![Admin new user form](images/01-admin-new-user.png)

After **Create**, the new person appears in the list.

![User created](images/02-admin-user-created.png)

*Behind the scenes:* `POST /api/users` on identity-service (admin only). The password is stored as a bcrypt hash.

## Step 2. Priya signs in

![Login](images/03-login.png)

*Behind the scenes:* `POST /api/auth/login` returns a 15-minute access token (kept in memory) and sets an httpOnly
refresh cookie. A page reload restores the session through the cookie.

The dashboard is empty on day one.

![Empty dashboard](images/04-dashboard-empty.png)

## Step 3. Priya creates activities (habits)

**Habits > New habit.** She creates *Morning run* (Exercise) and *Evening stretch* (Mindfulness). Habits are
**private** by default: nobody else can see them, not even her manager.

![New habit form](images/05-habit-form.png)

## Step 4. Done, missed and completed

Marking a habit is one click on **Mark done today**. For this story the earlier days were recorded the way the app
allows it (the API accepts back-filling up to 2 days):

| Habit | 2 days ago | Yesterday | Today | Result |
|---|---|---|---|---|
| Morning run | done | done | done | **3 days in a row**, best 3 |
| Evening stretch | done | **missed** | done | the streak **starts again at 1**, best 1 |

![Habits: done today, streaks](images/06-habits-done.png)

* **Done** = a completion was recorded for that day (`POST /api/events/activity`). Doing it twice in a day is
  harmless: it answers "already recorded".
* **Missed** = no completion for that day. There is no separate "missed" button: a gap simply breaks the streak and
  lowers the consistency numbers on the dashboard and in analytics.
* **Completed** goals and challenges are tracked from the same completions (a goal's progress is the number of
  completions inside its dates). A 3-day streak also triggers a notification:

![Notifications: streak milestone](images/09-notifications.png)

*Behind the scenes:* event-tracking saves the completion, updates the streak, then publishes `ActivityCompleted`
(challenge scores, analytics and recommendation timing all consume it) and, at 3, 7, 14, 30 days and so on,
`StreakMilestone` (notification-service).

## Step 5. Priya views her analytics

**Analytics** shows completions per day, active days out of the chosen range, and a breakdown by activity type, with
filters for activity type and date range.

![Analytics](images/07-analytics.png)

The **Dashboard** shows today's habits, her consistency and active challenges.

![Dashboard](images/08-dashboard.png)

Priya sees **only her own** analytics. Team analytics are not shown to employees at all (the server answers 403). Her
**manager** and the admins see team totals (counts, never names or habits). Team results show as soon as one person
has logged activity. (The minimum group size is the `MIN_GROUP_SIZE` setting of the insight service, default 1.)

**Challenges.** When Priya joins a challenge she only enrols: her score stays at 0. Each day she opens the challenge
and presses **Mark today as done**. That adds one point (once per day; pressing it again changes nothing), moves her up
the standings, and counts towards the challenge's badges. Completing a habit of the challenge's activity type also
scores, as before.

## Step 6. The Recommendations page

Open **Recommendations**. A habit gets a suggestion after its **first** completion, so both habits already have a card:

![Recommendations](images/10-recommendations.png)

* Each card shows the best time: the 2-hour window that holds most of her completions, and how many ("3 of 3
  times"). The suggested reminder is the start of that window.
* With only one completion the suggestion is a first guess ("1 of 1 times"). It gets firmer as more days of the same
  routine come in.

The times you see depend on when you run the story: the app learns from the moment you press "done". With real daily
use at about 07:30 the card reads *Best time: 7:15 AM – 9:15 AM*.

*How it works:* every `ActivityCompleted` event adds one to a 15-minute slot for that person and habit. When the page
opens, the browser sends its time zone, the slots are shifted to local time, and a sliding 2-hour window finds the
busiest part of the day. A suggestion needs **one completion** and **at least half of the completions inside the
window**. Details: [README](../README.md#recommendation-microservice).

## Step 7. Priya accepts the recommendation

Pressing **Accept** saves the reminder time for that habit. The card changes to a confirmation and stays that way
after a reload. **Not now** hides the suggestion for 14 days instead.

![Recommendation accepted](images/11-recommendation-accepted.png)

*Behind the scenes:* `POST /api/recommendations/{habitId}/accept` stores the accepted time in
`recommendation.decisions`. The saved time is the personalised reminder preference. Sending the reminder itself is
not built yet (see "What is not built" below).

---