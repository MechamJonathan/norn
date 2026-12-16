# Norn runbook

How to run Norn in production. The design's §13 says *why* it's built this way; this page says *what to type*. It grows through M6, with alerts.

**Server:** Hostinger KVM 1, Ubuntu 24.04, `2.25.244.112`. **Site:** https://nornboard.tech

## Logging in to the server

```bash
ssh root@2.25.244.112
```

Use the root password in 1Password ("Norn VPS root"). After 5 wrong passwords, fail2ban blocks your address for an hour. If that happens, wait it out, or use the browser terminal in hPanel.

## Setting up a new server (once)

Run both from the repo folder on your Mac. Each asks for the root password once:

```bash
ssh root@2.25.244.112 'bash -s' < deploy/server/setup.sh
ssh root@2.25.244.112 'bash -s' < deploy/server/install.sh
```

- **`setup.sh`** installs updates, swap, Docker, the firewall, fail2ban, and the SSH limits.
- **`install.sh`** creates `/opt/norn/.env` with fresh secrets, installs the deploy timer, and runs the first deploy. It prints the **invite code** once; save it in 1Password as "Norn invite code".

Both are safe to run again.

## How deploys work

Merging a PR to `main` is the whole deploy:

1. CI tests everything, then publishes the `norn-api` and `norn-web` images, tagged with the commit SHA, and moves the `:main` tag to them.
2. On the server, a timer runs `/opt/norn/bin/norn-deploy` every minute. When `:main` changes, it pulls the new images, runs database migrations, restarts the containers, and waits until the site answers.
3. The **Deploy · smoke test** job in GitHub Actions waits until the live site reports the new commit, then checks it.

**What's running:** https://nornboard.tech/api/v1/health/version

## Looking at logs (on the server)

```bash
journalctl -u norn-deploy -n 50     # what the deploy timer did
cd /opt/norn && docker compose ps   # are the containers up?
cd /opt/norn && docker compose logs --tail 100 api
cd /opt/norn && docker compose logs --tail 100 web   # Caddy, including HTTPS certificates
```

## A deploy failed

The deploy log says why. A failed build isn't retried, but the next commit on `main` is. To retry the same build after fixing something on the server:

```bash
rm /opt/norn/failed && systemctl start norn-deploy
```

## Rolling back (target: under 10 minutes)

1. Find the last good commit SHA: the full 40 characters, from GitHub's commit list or an earlier smoke test.
2. On the server, pin it:
   ```bash
   echo <sha> > /opt/norn/pin && systemctl start norn-deploy
   ```
3. Check https://nornboard.tech/api/v1/health/version.
4. Once the fix is merged, follow `main` again:
   ```bash
   rm /opt/norn/pin && systemctl start norn-deploy
   ```

No database rollback is needed, because migrations are expand → migrate → contract (design §13.4).

## The invite code

New members need it to sign up. To see it again:

```bash
grep INVITE /opt/norn/.env
```

To change it, edit that line, then run `cd /opt/norn && docker compose up -d api`. Set it to nothing to close sign-ups.

## Someone forgot their password

Norn sends no email, so the Operator resets passwords by hand. On the server:

```bash
cd /opt/norn && docker compose run --rm api reset-password --email member@example.com
```

1. It prints a **temporary password**, once. It never goes in the logs; only "who and when" does.
2. Send it to the member **privately**: a text or a call, not a group chat. Anyone holding it could log in until they change it.
3. They log in with it and are asked to choose a new password straight away. Nothing else in Norn works until they do.

The reset also logs them out on every device (within a minute) and clears a lockout from too many wrong passwords. If it says "No member has the email…", check the spelling: nothing was changed.

Members who still know their password can't change it from the app yet; that comes with the settings page (FR-AUTH-06). Until then, the reset above works for that too.

## Backups

Every night at 3 am Denver time, the database is dumped, encrypted by restic, and stored in the private Backblaze B2 bucket. The last 14 daily and 8 weekly backups are kept. 1Password's **"Norn backups"** item holds the bucket name, the endpoint, and the restic password. **Without that password, the backups can't be read.**

On the server:

```bash
journalctl -u norn-backup -n 30          # how the last backup went
cat /opt/norn/backups/last-success      # when the last good backup finished
systemctl start norn-backup             # back up right now
/opt/norn/bin/norn-restore-check        # restore the newest backup into a throwaway database and check it
```

### Restore drill (monthly)

Run `/opt/norn/bin/norn-restore-check`, then add a line below. If it fails, fix the backups first.

| Date | Result | Notes |
|---|---|---|
| 2026-12-16 | ✅ Passed | First backup, checked by `install-backup.sh`: 2 members, 2 Sagas, 18 Quests, 52 Tasks. |

### Restoring for real (the server is gone)

1. Set up a new server with `setup.sh` and `install.sh` (above).
2. Rebuild `/opt/norn/backup.env` from the "Norn backups" item in 1Password. Make a new B2 application key if you didn't save the old one. The file is four lines:
   ```
   RESTIC_REPOSITORY=s3:https://<endpoint>/<bucket>
   AWS_ACCESS_KEY_ID=<key ID>
   AWS_SECRET_ACCESS_KEY=<key>
   RESTIC_PASSWORD=<restic password>
   ```
   Run `chmod 600 /opt/norn/backup.env`, then run `install-backup.sh`. It keeps an existing `backup.env` and reconnects to the existing backups.
3. Stop the API, restore the newest dump into the database, and start the API again:
   ```bash
   cd /opt/norn && docker compose stop api web
   docker run --rm -i --env-file backup.env restic/restic:0.18.0 dump --tag nightly latest /norn.dump > /root/norn.dump
   docker compose exec -T postgres pg_restore -U norn -d norn --clean --if-exists --no-owner < /root/norn.dump
   docker compose up -d
   ```
4. Check https://nornboard.tech and log in.

