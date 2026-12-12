import React from 'react';
import { Modal } from 'react-native';
import { town } from '../map/districts';
import { T } from '../i18n';
import { Button, Card, Overline, Screen, Txt } from '../ui/kit';

export function Town({ close }: { close: () => void }) {
  const c = T.town;
  return (
    <Modal visible animationType="none" onRequestClose={close}>
      <Screen title={c.name} testID="town" footer={<Button label={T.common.back} testID="town-close" onPress={close} />}>
        <Txt>{c.about}</Txt>
        <Card>
          <Overline>{c.population(town)}</Overline>
          <Txt dim>{c.area(town.area)}</Txt>
        </Card>
        <Txt dim>{c.method}</Txt>
        {town.districts.map(d => (
          <Card key={d.id} testID={'district-' + d.id}>
            <Overline>{d.name}</Overline>
            <Txt>{c.type(d.kind)} · {c.area(d.area)}</Txt>
            <Txt>{c.population(d)}</Txt>
            <Txt dim>{c.shares(d.shares)}</Txt>
          </Card>
        ))}
        <Txt dim>{c.sources}</Txt>
        <Txt dim>{T.about.map}</Txt>
      </Screen>
    </Modal>
  );
}
