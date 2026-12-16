# Norn runbook

How to run Norn in production. The design's §13 says *why* it's built this way; this page says *what to type*. It grows through M6, with backups, the restore drill, password resets, and alerts.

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
