import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMember } from "@/entities/member";
import { useTexts } from "@/shared/i18n";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { PageTitle, Panel, PanelTitle } from "@/shared/ui";
import { type Device, loadDevices, type NewDevice } from "../api/devices";
import { texts } from "../config/texts";
import { AddDevice } from "./AddDevice";
import { DeviceRow } from "./DeviceRow";
import styles from "./DevicesPage.module.css";
import { restoreFocus } from "./focus";
import { KeyPanel } from "./KeyPanel";

function missingFrom(listed: Device[], devices: Device[]) {
  return devices.filter(({ id }) => !listed.some((other) => other.id === id));
}

export function DevicesPage() {
  const t = useTexts(texts);
  const { id: memberId } = useMember();
  const devices = useLoad(useCallback(() => loadDevices(memberId), [memberId]));
  const loaded = devices.status === "ready" ? devices.data : undefined;
  const [withKey, setWithKey] = useState<NewDevice[]>([]);
  const [unlisted, setUnlisted] = useState<Device[]>([]);
  const [revokedIds, setRevokedIds] = useState<string[]>([]);
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    if (loaded) setUnlisted((created) => missingFrom(loaded, created));
  }, [loaded]);

  if (devices.status === "loading") return <Loading />;
  if (devices.status === "failed") {
    return <LoadingFailed onRetry={devices.reload} />;
  }

  const listed = [
    ...devices.data,
    ...missingFrom(devices.data, unlisted),
  ].filter(({ id }) => !revokedIds.includes(id));

  function addCreated(device: NewDevice) {
    const { key: _, ...created } = device;
    setWithKey((others) => [device, ...others]);
    setUnlisted((others) => [...others, created]);
    devices.reload();
  }

  function dropKey(id: string) {
    setWithKey((others) => others.filter((device) => device.id !== id));
  }

  function closeKey(id: string) {
    flushSync(() => dropKey(id));
    restoreFocus(list.current);
  }

  function hideRevoked(id: string) {
    flushSync(() => {
      setRevokedIds((ids) => [...ids, id]);
      dropKey(id);
    });
    restoreFocus(list.current);
    devices.reload();
  }

  return (
    <>
      <PageTitle intro={t.intro}>{t.title}</PageTitle>
      {withKey.map((device) => (
        <KeyPanel
          key={device.id}
          device={device}
          onSaved={() => closeKey(device.id)}
        />
      ))}
      <div className={styles.columns}>
        <Panel
          ref={list}
          tabIndex={-1}
          aria-label={t.machines}
          className={styles.machines}
        >
          <PanelTitle>{t.machines}</PanelTitle>
          {listed.length === 0 ? (
            <p className={styles.none}>{t.none}</p>
          ) : (
            <ul className={styles.list}>
              {listed.map((device) => (
                <DeviceRow
                  key={device.id}
                  device={device}
                  onRevoked={() => hideRevoked(device.id)}
                />
              ))}
            </ul>
          )}
        </Panel>
        <AddDevice onCreated={addCreated} onFailed={devices.reload} />
      </div>
    </>
  );
}
