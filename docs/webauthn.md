# Set up security keys and passkeys

Bigcapital uses WebAuthn to verify sign-ins with a hardware security key or a
passkey stored on your device or in a password manager. You can use either as a
second factor. A discoverable credential that supports user verification can
also sign you in without entering your email or password.

## Configure a self-hosted instance

Use a WebAuthn-capable browser and serve the web app over HTTPS in production.
For local development, use `http://localhost:4000`.

Set `BASE_URL` in the server's `.env` to the public web app URL. Bigcapital uses
its hostname as the default relying party (RP) ID and its origin as the default
allowed origin. For a local checkout, set `BASE_URL=http://localhost:4000` to
replace the example value in `.env.example`. When `BASE_URL` is empty, the
WebAuthn defaults are `localhost` and `http://localhost:4000`.

Use these optional variables to override the defaults.

| Variable           | Value                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `WEBAUTHN_RP_ID`   | Web app hostname or a valid parent domain shared by the allowed origins. Use a bare hostname.                                            |
| `WEBAUTHN_ORIGIN`  | Exact web app origin, including scheme and any non-default port. Omit paths and trailing slashes. Separate multiple origins with commas. |
| `WEBAUTHN_RP_NAME` | Name shown in WebAuthn prompts. Defaults to `TWO_FACTOR_ISSUER` or `Bigcapital`.                                                         |

For a web app at `https://app.example.com` with a separate API hostname, use
the web app hostname and origin in the WebAuthn settings.

```env
BASE_URL=https://app.example.com
WEBAUTHN_RP_ID=app.example.com
WEBAUTHN_ORIGIN=https://app.example.com
WEBAUTHN_RP_NAME=Bigcapital
```

Choose the RP ID before users enroll. Changing it requires users to register
their credentials again. For multiple web app origins, every origin must be
compatible with the same RP ID.

Apply the system database migration that creates the WebAuthn credential and
challenge tables. From a source checkout, run the following from the repo root
using Node.js 22 and with the database running.

```bash
pnpm run build:server
pnpm run system:migrate:latest
```

For production Docker Compose, run the `database_migration` service from the
updated release. Restart the API after the migration and configuration changes
so it picks up the new environment. For Docker Compose, recreate the API
container to reload `.env`.

## Register a security key or passkey

1. Sign in and open **Preferences → Security**.
2. Under **Security keys and passkeys**, select **Add security key or passkey**.
3. Enter a name you’ll recognize later and confirm your identity as prompted.
   Enter your password if you have one. If you already use two-factor
   authentication, confirm with an enrolled key or passkey, your authenticator
   app, or an unused recovery code as offered. For a Google-only account,
   confirm the linked Google account with **Continue with Google** when adding
   the first key or passkey or when using an authenticator app or recovery code
   to approve a new one. See the [Google Sign-In setup guide](google-auth.md).
4. Select **Register key**. In the browser prompt, choose your hardware security
   key or the device or password manager where you want to save the passkey.
5. Save any recovery codes shown in a secure place you can access if you lose
   the credential. Each code can be used once.

If your organization requires two-factor authentication during sign-in, choose
**Security key or passkey** when prompted to set up a method, then follow the
registration prompt before continuing.

## Verify sign-in

- **Second factor.** Sign in as usual. When prompted for two-factor
  authentication, choose **Security key or passkey**, then select **Use security
  key or passkey** and complete the browser prompt.
- **Passwordless sign-in.** On the login page, select **Sign in with a passkey**
  and choose the registered credential. Complete user verification with your
  PIN, biometrics, or device unlock as prompted. This flow requires a discoverable
  credential, which the browser can find without asking for your email first.
  A hardware key that only supports non-discoverable credentials can still be
  used as a second factor when the enrollment flow accepts it.

## Troubleshooting

| Symptom                                                                                             | What to check                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The passkey sign-in button is missing or registration is unavailable.                               | Open the app in a WebAuthn-capable browser over HTTPS or at `http://localhost:4000` for local development.                                                                                                                                                                                                              |
| The browser rejects the domain or the server rejects verification.                                  | Compare the address in the browser with `WEBAUTHN_ORIGIN` and confirm the web app hostname matches or is a subdomain of `WEBAUTHN_RP_ID`. Check `BASE_URL` if you rely on defaults.                                                                                                                                     |
| Your credential appears during two-factor verification but is unavailable for passwordless sign-in. | Check whether the authenticator saved a discoverable credential and supports user verification. Register a passkey on a supported device or password manager if needed.                                                                                                                                                 |
| You lost a key or access to a passkey.                                                              | Use another enrolled method or an unused recovery code when prompted for two-factor verification. After signing in, register a replacement and remove the lost credential in **Preferences → Security**. If your organization requires two-factor authentication, keep an enrolled method before removing the last key. |
