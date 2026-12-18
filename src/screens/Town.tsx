import React, { useState } from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { town } from '../map/districts';
import { T } from '../i18n';
import { ActionIcon } from '../ui/ActionIcon';
import { GLASS, UI } from '../scenes/palette';
import { Button, Row, Overline, Screen, Txt } from '../ui/kit';
import { G, R } from '../ui/theme';

const colors = [UI.amber, UI.green, UI.blue, UI.red];

export function Town({ close }: { close: () => void }) {
  // У Modal своё окно Android. Системные панели могут занимать другую часть окна, чем в App.
  return (
    <Modal visible animationType="none" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.safe}>
          <CityGuide close={close} />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function District({ d, first }: { d: typeof town.districts[number]; first: boolean }) {
  const [open, setOpen] = useState(first);
  const c = T.town;
  return (
    <View style={[styles.panel, open && styles.open]} testID={'district-' + d.id}>
      <Row style={styles.summary} testID={'district-toggle-' + d.id} onPress={() => setOpen(!open)}
        expanded={open} label={[d.name, c.type(d.kind), c.area(d.area), c.population(d)].join('. ')}>
        <View style={styles.heading}>
          <Txt style={styles.name}>{d.name}</Txt>
          <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
            <ActionIcon name="next" size={18} color={UI.green} />
          </View>
        </View>
        <Txt dim style={styles.kind}>{c.type(d.kind)} · {c.area(d.area)}</Txt>
        <Txt dim>{c.population(d)}</Txt>
        <View style={styles.bar}>
          {d.shares.map((value, i) => <View key={i} style={{ flex: value, backgroundColor: colors[i] }} />)}
        </View>
      </Row>
      {open ? (
        <View style={styles.legend} testID={'district-land-' + d.id}>
          {d.shares.map((value, i) => (
            <View key={i} style={styles.key}>
              <View style={[styles.dot, { backgroundColor: colors[i] }]} />
              <Txt dim style={styles.label}>{c.land(i)}</Txt>
              <Txt style={styles.share}>{c.percent(value)}</Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function CityGuide({ close }: { close: () => void }) {
  const c = T.town;
  return (
    <Screen title={c.name} overline={c.open} testID="town" scrollID="town-scroll"
      footer={<Button icon="back" label={T.common.back} kind="ghost" testID="town-close" onPress={close} />}>
      <View style={styles.panel}>
        <View style={styles.river} testID="town-river">
          <Image source={require('../../assets/controls/river.png')} accessible={false} fadeDuration={0} style={styles.picture} />
        </View>
        <View style={styles.figures}>
          <View style={styles.figure}>
            <Txt dim>{c.populationLabel} · {c.year(town.year)}</Txt>
            <Txt style={styles.number}>{c.residents(town.population)}</Txt>
          </View>
          <View style={styles.figure}>
            <Txt dim>{c.areaLabel}</Txt>
            <Txt style={[styles.number, styles.kind]}>{c.area(town.area)}</Txt>
          </View>
        </View>
      </View>
      <Txt style={styles.about}>{c.about}</Txt>
      <Overline color={UI.amber}>{c.districts}</Overline>
      {town.districts.map((d, i) => <District key={d.id} d={d} first={i === 0} />)}
      <Overline color={UI.amber}>{c.methodHead}</Overline>
      <Txt dim>{c.method}</Txt>
      <Txt dim>{c.sources}</Txt>
      <Txt dim testID="town-attribution">{T.about.map}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  panel: { borderRadius: R.card + 4, borderColor: UI.line, borderTopColor: GLASS.edge, borderWidth: 1, overflow: 'hidden', backgroundColor: GLASS.panel },
  open: { borderColor: '#55988a' },
  river: { width: '100%', aspectRatio: 360 / 92 },
  picture: { width: '100%', height: '100%' },
  figures: { padding: G.m, flexDirection: 'row', flexWrap: 'wrap', gap: G.s, backgroundColor: GLASS.window },
  figure: { flexGrow: 1, gap: 2 },
  number: { fontSize: 21, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  about: { fontSize: 16, lineHeight: 22 },
  heading: { flexDirection: 'row', gap: G.s, alignItems: 'center' },
  summary: { borderWidth: 0, backgroundColor: 'transparent', gap: 3, padding: G.m },
  name: { flex: 1, fontWeight: '600' },
  kind: { color: UI.green },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', marginTop: 6, gap: 2, backgroundColor: UI.bg },
  legend: { gap: 5, padding: G.m, backgroundColor: GLASS.window },
  key: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  dot: { width: 8, height: 8, borderRadius: 3 },
  label: { flex: 1 },
  share: { fontSize: 14, lineHeight: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
});
