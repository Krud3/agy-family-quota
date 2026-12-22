import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMember } from "@/entities/member";
import { useTexts } from "@/shared/i18n";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { PageTitle, Panel, PanelTitle } from "@/shared/ui";
import { loadDevices, type NewKey } from "../api/devices";
import { texts } from "../config/texts";
import { AddDevice } from "./AddDevice";
import { DeviceRow } from "./DeviceRow";
import styles from "./DevicesPage.module.css";
import { restoreFocus } from "./focus";
import { KeyPanel } from "./KeyPanel";

export function DevicesPage() {
  const t = useTexts(texts);
  const { id: memberId } = useMember();
  const devices = useLoad(useCallback(() => loadDevices(memberId), [memberId]));
  const [newKeys, setNewKeys] = useState<NewKey[]>([]);
  const [revokedIds, setRevokedIds] = useState<string[]>([]);
  const list = useRef<HTMLElement>(null);

  if (devices.status === "loading") return <Loading />;
  if (devices.status === "failed") {
    return <LoadingFailed onRetry={devices.reload} />;
  }

  const listed = devices.data.filter(({ id }) => !revokedIds.includes(id));

  function showKey(key: NewKey) {
    setNewKeys((keys) => [key, ...keys]);
    devices.reload();
  }

  function dropKey(deviceId: string) {
    flushSync(() =>
      setNewKeys((keys) => keys.filter((key) => key.deviceId !== deviceId)),
    );
    restoreFocus(list.current);
  }

  function hideRevoked(id: string) {
    flushSync(() => setRevokedIds((ids) => [...ids, id]));
    restoreFocus(list.current);
    devices.reload();
  }

  return (
    <>
      <PageTitle intro={t.intro}>{t.title}</PageTitle>
      {newKeys.map((key) => (
        <KeyPanel
          key={key.deviceId}
          newKey={key}
          onSaved={() => dropKey(key.deviceId)}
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
        <AddDevice onCreated={showKey} />
      </div>
    </>
  );
}
