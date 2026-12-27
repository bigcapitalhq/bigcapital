# Product feedback

Signed-in workspace members can use **Help → Share feedback** to send a topic, a message and an optional face rating. The menu item is hidden when the server has no PostHog project token.

## Enable feedback

Set `POSTHOG_API_KEY` to the PostHog project token and restart the API. This enables the installation's existing event tracking as well as feedback. Set `POSTHOG_HOST` to the project's ingestion host if it differs from the US default. For EU Cloud, use `https://eu.i.posthog.com`. A self-hosted instance or proxy must support the [Capture v1 analytics endpoint](https://posthog.com/docs/api/capture-v1).

The server sends one **Feedback submitted** event on submission. The message is visible to people with access to those events in PostHog. The event uses Bigcapital's existing workspace and user identity, so feedback is attributable. Bigcapital does not attach accounting records, pages or screenshots.

## Review feedback in PostHog

Use **Product Analytics** and select `Feedback submitted`. Filter on `source = dashboard_help`. Group by `topic` to compare `bug_report`, `feature_request`, `improvement`, `praise` and `other`. Inspect the event's `message` alongside its `tenantId` and `userId` when following up.

For a **Product Feedback** dashboard, save the following [breakdowns](https://posthog.com/docs/product-analytics/trends/breakdowns) and insights.

| Insight | Measure or filter |
| --- | --- |
| Total submissions | Count all feedback events, including those without a rating |
| Average rating | Average the numeric `rating` property where it is set |
| Satisfaction over time | Plot the same average by week |
| Face distribution | Count rated events by `sentiment` |
| Feedback by topic | Count all events by `topic` |
| Recent feedback | Show timestamp, topic, rating and message, newest first |
| Negative feedback | Filter the table to ratings 1 and 2 |

Scores map to 1 for terrible, 2 for poor, 3 for good and 4 for great. Unrated messages omit both `rating` and `sentiment`. To verify delivery, send a test message with no sensitive data and check that it appears in the intended project.
