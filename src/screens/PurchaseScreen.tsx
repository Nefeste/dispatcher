import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { GLASS, UI } from '../scenes/palette';
import { ActionIcon } from '../ui/ActionIcon';
import { freeOpen } from '../state/free';
import { readBest } from '../state/progress';
import { T } from '../i18n';
import { buyCampaign, campaignPrice, needsAccessSave, purchaseEnabled, restoreCampaign, type PurchaseStatus } from '../money';
import { Button, Card, Screen, Txt } from '../ui/kit';

export function PurchaseScreen({ onOpen, onBack }: { onOpen: (eligible: boolean) => void; onBack: () => void }) {
  const [price, setPrice] = useState<string | null>(null);
  const [eligible, setEligible] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<PurchaseStatus | null>(() => needsAccessSave() ? 'localError' : null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(false);
  const running = useRef(false);
  const refresh = async () => {
    setChecking(true);
    setNotice(null);
    const amount = await campaignPrice();
    if (alive.current) {
      setPrice(amount);
      setChecking(false);
    }
  };
  useEffect(() => {
    alive.current = true;
    void readBest().then(best => {
      if (!alive.current) return;
      const ready = freeOpen(best);
      setEligible(ready);
      if (ready && !needsAccessSave()) void refresh();
    });
    return () => { alive.current = false; };
  }, []);
  const act = async (action: () => Promise<PurchaseStatus>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (result === 'open') onOpen(eligible === true);
      else if (alive.current) {
        if (result === 'priceChanged' || result === 'localError') setPrice(null);
        setNotice(result);
      }
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const P = T.purchase;
  const retrySave = notice === 'localError' || needsAccessSave();
  const status = busy ? P.wait : retrySave ? P.status.localError : notice ? P.status[notice]
    : checking ? P.checking : eligible && !price ? P.noPrice : null;
  return (
    <Screen title={P.title} scrollID="purchase-scroll" testID="purchase"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="purchase-back" />}>
      <Card style={styles.cover}>
        <View style={styles.winter} testID="purchase-cover">
          <Image source={require('../../assets/controls/road-winter.png')} accessible={false} fadeDuration={0} style={styles.panorama} />
        </View>
        <View style={styles.details}>
          <Txt>{P.lead}</Txt>
          <View style={styles.line}>
            <ActionIcon name="check" color={UI.green} size={20} />
            <Txt dim style={styles.once}>{P.once}</Txt>
          </View>
        </View>
      </Card>
      {eligible === false ? (
        <Card style={styles.line}>
          <ActionIcon name="calendar" size={22} color={UI.amber} />
          <Txt style={styles.condition} testID="purchase-condition">{P.needWeek}</Txt>
        </Card>
      ) : null}
      {status ? <Card accent={UI.amber}><Txt testID="purchase-status">{status}</Txt></Card> : null}
      {eligible && !retrySave && !checking ? (
        price ? <Button label={P.buy(price)} disabled={busy}
          onPress={() => void act(() => buyCampaign(price, () => alive.current))} testID="purchase-buy" />
          : <Button icon="again" label={P.refresh} disabled={busy} onPress={() => void refresh()} testID="purchase-refresh" />
      ) : null}
      <Txt dim>{P.migration}</Txt>
      <Button icon="again" label={retrySave ? P.saving : P.restore} kind={retrySave ? 'primary' : 'ghost'}
        disabled={eligible === null || !purchaseEnabled || busy} onPress={() => void act(restoreCampaign)} testID="purchase-restore" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { padding: 0, overflow: 'hidden', gap: 0, borderTopColor: GLASS.edge },
  winter: { width: '100%', aspectRatio: 3.6, overflow: 'hidden' },
  panorama: { width: '100%', height: '100%', resizeMode: 'cover' },
  details: { gap: 10, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  once: { flex: 1, color: UI.green },
  condition: { flex: 1, fontSize: 15, lineHeight: 21 },
});
