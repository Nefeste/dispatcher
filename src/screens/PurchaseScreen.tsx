import React, { useEffect, useRef, useState } from 'react';
import { freeOpen } from '../state/free';
import { readBest } from '../state/progress';
import { T } from '../i18n';
import { buyCampaign, campaignPrice, needsAccessSave, purchaseEnabled, restoreCampaign, type PurchaseStatus } from '../money';
import { Button, Screen, Txt } from '../ui/kit';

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
    <Screen title={P.title} lead={P.lead} testID="purchase"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="purchase-back" />}>
      <Txt dim>{P.once}</Txt>
      {eligible === false ? <Txt testID="purchase-condition">{P.needWeek}</Txt> : null}
      <Txt dim>{P.migration}</Txt>
      {status ? <Txt dim testID="purchase-status">{status}</Txt> : null}
      {eligible && !retrySave && !checking ? (
        price ? <Button label={P.buy(price)} disabled={busy}
          onPress={() => void act(() => buyCampaign(price, () => alive.current))} testID="purchase-buy" />
          : <Button label={P.refresh} disabled={busy} onPress={() => void refresh()} testID="purchase-refresh" />
      ) : null}
      <Button label={retrySave ? P.saving : P.restore} kind={retrySave ? 'primary' : 'ghost'}
        disabled={eligible === null || !purchaseEnabled || busy} onPress={() => void act(restoreCampaign)} testID="purchase-restore" />
    </Screen>
  );
}
