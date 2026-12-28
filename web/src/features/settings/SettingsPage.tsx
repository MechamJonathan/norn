import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router";
import { TopBar } from "../../app/TopBar";
import { ApiError } from "../../shared/api/client";
import { type SettingsPatch, useMe, useUpdateSettings } from "../../shared/api/queries";
import type { Me } from "../../shared/api/types";
import { Button, TextField } from "../../shared/ui/controls";
import controlStyles from "../../shared/ui/controls.module.css";
import { Frame } from "../../shared/ui/Frame";
import { useNotices } from "../../shared/ui/notices";
import styles from "./settings.module.css";
import { deviceTimeZone, timeIn, timeZoneGroups, timeZoneName } from "./timeZones";

/** /settings: your name, time zone, and which extras show (FR-AUTH-06). */
export function SettingsPage() {
  const me = useMe();

  return (
    <>
      <TopBar section="Settings" />
      <main className={styles.main}>
        <h1 className={styles.title}>Settings</h1>
        {me.data && (
          <>
            <ProfileSection me={me.data} />
            <ExtrasSection me={me.data} />
            <Section id="sign-in" title="Sign-in">
              <p className={styles.line}>
                <span>
                  You sign in as <strong>{me.data.email}</strong>.
                </span>
                <Link to="/change-password?returnTo=/settings">Change password</Link>
              </p>
            </Section>
          </>
        )}
      </main>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={`settings-${id}`}>
      <div className={styles.sectionHeader}>
        <h2 id={`settings-${id}`} className={styles.sectionTitle}>{title}</h2>
        <span className={styles.rule} aria-hidden="true" />
      </div>
      <Frame color="#3a424b"><div className={styles.panel}>{children}</div></Frame>
    </section>
  );
}

const COULD_NOT_SAVE = { tone: "error" as const, title: "Couldn't save", body: "Your settings are unchanged. Try again." };

function ProfileSection({ me }: { me: Me }) {
  const update = useUpdateSettings();
  const { notify } = useNotices();
  const [displayName, setDisplayName] = useState(me.displayName);
  const [timeZone, setTimeZone] = useState(me.timeZone);
  const now = useNow();

  const device = deviceTimeZone();
  const dirty = displayName !== me.displayName || timeZone !== me.timeZone;
  const apiError = update.error instanceof ApiError ? update.error : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const patch: SettingsPatch = {};
    if (displayName !== me.displayName) patch.displayName = displayName;
    if (timeZone !== me.timeZone) patch.timeZone = timeZone;
    try {
      const saved = await update.mutateAsync(patch);
      setDisplayName(saved.displayName);   // the server trims it
      notify({ tone: "info", title: "Saved", body: "Your profile is up to date." });
    } catch (error) {
      // Field errors are shown in the form.
      if (!(error instanceof ApiError && Object.keys(error.errors).length > 0)) notify(COULD_NOT_SAVE);
    }
  }

  return (
    <Section id="profile" title="Profile">
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <TextField label="Display name" autoComplete="name" maxLength={80} value={displayName}
          onChange={(e) => setDisplayName(e.target.value)} error={apiError?.fieldError("displayName")} />

        <div className={controlStyles.field}>
          <label htmlFor="settings-time-zone" className={controlStyles.label}>Time zone</label>
          <select id="settings-time-zone" className={controlStyles.input} value={timeZone}
            aria-describedby="settings-time-zone-hint" onChange={(e) => setTimeZone(e.target.value)}>
            {timeZoneGroups(me.timeZone, device).map(({ region, zones }) => (
              <optgroup key={region} label={region}>
                {zones.map((zone) => <option key={zone} value={zone}>{timeZoneName(zone)}</option>)}
              </optgroup>
            ))}
          </select>
          <span id="settings-time-zone-hint" className={apiError?.fieldError("timeZone") ? controlStyles.error : controlStyles.hint}>
            {apiError?.fieldError("timeZone") ?? `It's ${timeIn(timeZone, now)} there. This decides what counts as today and overdue.`}
          </span>
          {device !== timeZone && (
            <button type="button" className={styles.linkButton} onClick={() => setTimeZone(device)}>
              Use this device's time zone ({timeZoneName(device)})
            </button>
          )}
        </div>

        <div><Button type="submit" variant="primary" disabled={!dirty || update.isPending}>Save</Button></div>
      </form>
    </Section>
  );
}

type Extra = "showProgressBar" | "showQuestComplete" | "showHero";

const EXTRAS: { setting: Extra; name: string; what: string }[] = [
  { setting: "showProgressBar", name: "Saga progress bar", what: "How much of a Saga is done, under its board." },
  { setting: "showQuestComplete", name: "“Quest complete” moment", what: "A short celebration when a Quest reaches Urd." },
  { setting: "showHero", name: "Hero", what: "The Hero tool, your portrait in the tool bar, and “Level up”. You keep earning levels while it's off." },
];

/** Each switch saves as soon as it's flipped. */
function ExtrasSection({ me }: { me: Me }) {
  const update = useUpdateSettings();
  const { notify } = useNotices();

  return (
    <Section id="extras" title="Extras">
      <ul className={styles.extras}>
        {EXTRAS.map(({ setting, name, what }) => (
          <li key={setting}>
            <label className={styles.extra} htmlFor={setting}>
              <span className={styles.extraText}>
                <span>{name}</span>
                <span id={`${setting}-what`} className={styles.what}>{what}</span>
              </span>
              <button
                id={setting}
                type="button"
                role="switch"
                className={styles.switch}
                aria-label={name}
                aria-describedby={`${setting}-what`}
                aria-checked={me[setting]}
                onClick={() => update.mutate({ [setting]: !me[setting] }, { onError: () => notify(COULD_NOT_SAVE) })}
              />
            </label>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The current time, refreshed often enough for a clock that shows minutes. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
