# Demo security scope

This project is a local demonstration. Do not deploy it as a public service. The API refuses ordinary production startup, the launcher sets only fictional credentials, and its Node fetch transport blocks non-loopback destinations except its explicitly rewritten local Telegram simulation.

The core authentication, approval, conflict-checking, retention, backup and bot code is included to demonstrate implementation. The simulated CAPTCHA and Telegram console are **not security products** and must not be reused as production protections. A public copy of source can still reveal design patterns or bugs shared with another system; sanitization is not a proof of production security.

Never commit client data, databases, .env files, OAuth material, recovery codes, private keys or server logs. The publication packager uses an allowlist rather than relying only on .gitignore. Scan the final folder and any future Git history before publication. The fixed local demo password is intentionally public and has no connection to any real account.

No automatic deployment or GitHub publishing workflow is included. Integrations require independently provisioned credentials and an independent security review before real use.
