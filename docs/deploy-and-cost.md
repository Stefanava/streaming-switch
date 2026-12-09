# Deploy and cost

## Summary

- **Runs on:** your machine only. Not deployed.
- **Budget:** free tier, plus up to £5 a month for the optional Q&A, with a hard cap.
- **Expected cost:** nothing. Spotify and Tidal developer access are free, The Q&A, if switched on, is about 2p a question on Claude Opus 5.5. It refuses to call the model once the month's spend could pass `AI_MONTHLY_CAP_GBP` (default £5). Set a spend limit on the API account as well.

## Notes

- Spotify development mode needs a Premium account and allows 5 users, for personal, non-commercial use.
- If the dashboard is ever published, it's a static page, so it can be hosted for free without Fly. Your library data should not be published with it.
- Fly config from the template is unused for now.
