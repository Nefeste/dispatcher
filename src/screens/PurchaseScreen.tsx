import React, { useEffect, useRef, useState } from 'react';
import { T } from '../i18n';
import { buyCampaign, campaignPrice, purchaseEnabled, restoreCampaign, type PurchaseStatus } from '../money';
import { Button, Screen, Txt } from '../ui/kit';

export function PurchaseScreen({ onOpen, onBack }: { onOpen: () => void; onBack: () => void }) {
  const [price, setPrice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<PurchaseStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(false);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    void campaignPrice().then(amount => {
      if (alive.current) { setPrice(amount); setLoaded(true); }
    });
    return () => { alive.current = false; };
  }, []);
  const act = async (action: () => Promise<PurchaseStatus>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (result === 'open') onOpen();
      else if (alive.current) setNotice(result);
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const P = T.purchase;
  const status = notice ? P.status[notice] : loaded && !price ? P.noPrice : null;
  return (
    <Screen title={P.title} lead={P.lead} testID="purchase"
      footer={<Button label={T.common.back} kind="ghost" onPress={onBack} testID="purchase-back" />}>
      <Txt dim>{P.once}</Txt>
      {price ? <Button label={P.buy(price)} disabled={busy} onPress={() => void act(buyCampaign)} testID="purchase-buy" /> : null}
      <Button label={P.restore} kind="ghost" disabled={!purchaseEnabled || busy} onPress={() => void act(restoreCampaign)} testID="purchase-restore" />
      {status ? <Txt dim testID="purchase-status">{status}</Txt> : null}
    </Screen>
  );
}
