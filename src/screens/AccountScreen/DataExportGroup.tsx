import React, { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import {
  dataExportDownloadUrl,
  exportAllowedFrom,
  getMyDataExport,
  requestDataExport,
  type MyDataExport,
} from '../../api/dataExport';
import { SettingsGroup, SettingsRow, useToast, type SettingsRowProps } from '../../components/ui';
import { useTranslation } from '../../i18n';
import { dataExportView, isCollecting, longDate } from './dataExportLogic';

/** How often the group asks again while the archive is being collected (seconds to a minute). */
const POLL_MS = 5_000;

/**
 * «My data» on the Account screen (ssz-platform plan 96, step 19): «Download my data» →
 * «Preparing…» → a link the browser opens (signed for one hour, asked anew on every tap). Until the
 * next request is allowed the button gives way to the date — sooner only through support.
 * Needs the network; offline the group is not drawn.
 */
export function DataExportGroup() {
  const { t, language } = useTranslation();
  const toast = useToast();
  const [state, setState] = useState<MyDataExport | null>(null);
  const [failed, setFailed] = useState(false);
  const [refusedUntil, setRefusedUntil] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await getMyDataExport();
      setState(next);
      setFailed(next === null);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const collecting = isCollecting(state?.latest);
  useEffect(() => {
    if (!collecting) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [collecting, load]);

  const ask = async () => {
    setBusy(true);
    try {
      const latest = await requestDataExport();
      setState((prev) => ({ latest, nextAllowedAt: prev?.nextAllowedAt ?? null }));
      toast.show(t('dataExport.requested'));
      void load();
    } catch (e) {
      const until = exportAllowedFrom(e);
      if (until) setRefusedUntil(until);
      else toast.show(t('dataExport.requestFailed'));
    } finally {
      setBusy(false);
    }
  };

  const open = async (id: string) => {
    try {
      const url = await dataExportDownloadUrl(id);
      if (!url) throw new Error('no link');
      await Linking.openURL(url);
    } catch {
      toast.show(t('dataExport.openFailed'));
      void load();
    }
  };

  if (failed && !state) {
    return (
      <SettingsGroup title={t('dataExport.group')}>
        <SettingsRow
          isFirst
          type="navigate"
          icon="DownloadSimple"
          label={t('dataExport.request')}
          sub={t('dataExport.loadFailed')}
          onPress={() => void load()}
        />
      </SettingsGroup>
    );
  }
  if (!state) return null;

  const view = dataExportView(state, Date.now(), refusedUntil);
  const rows: Array<{ key: string } & SettingsRowProps> = [];
  if (view.collecting) {
    rows.push({
      key: 'collecting',
      type: 'value',
      icon: 'HourglassMedium',
      label: t('dataExport.request'),
      value: t('dataExport.preparing'),
      sub: t('dataExport.preparingSub'),
    });
  }
  if (view.ready) {
    const ready = view.ready;
    rows.push({
      key: 'ready',
      type: 'navigate',
      icon: 'DownloadSimple',
      label: t('dataExport.download'),
      sub: ready.expiresAt
        ? t('dataExport.availableUntil', { date: longDate(ready.expiresAt, language) })
        : undefined,
      onPress: () => void open(ready.id),
    });
  }
  if (view.waitUntil) {
    rows.push({
      key: 'wait',
      type: 'value',
      icon: 'Clock',
      label: t('dataExport.next'),
      value: longDate(view.waitUntil, language),
      sub: t('dataExport.soonerSupport'),
    });
  }
  if (view.canRequest) {
    rows.push({
      key: 'request',
      type: 'navigate',
      icon: 'DownloadSimple',
      label: t('dataExport.request'),
      value: busy ? t('dataExport.preparing') : undefined,
      sub: view.lastFailed ? t('dataExport.lastFailed') : t('dataExport.requestSub'),
      onPress: () => {
        if (!busy) void ask();
      },
    });
  }

  return (
    <SettingsGroup title={t('dataExport.group')}>
      {rows.map(({ key, ...row }, i) => (
        <SettingsRow key={key} {...row} isFirst={i === 0} />
      ))}
    </SettingsGroup>
  );
}
