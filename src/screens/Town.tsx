import React from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { town } from '../map/districts';
import { T } from '../i18n';
import { UI } from '../scenes/palette';
import { Button, Card, Overline, Screen, Txt } from '../ui/kit';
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

function CityGuide({ close }: { close: () => void }) {
  const c = T.town;
  return (
    <Screen title={c.name} overline={c.open} testID="town" scrollID="town-scroll"
      footer={<Button icon="back" label={T.common.back} kind="ghost" testID="town-close" onPress={close} />}>
      <View style={styles.panorama}>
        <View style={styles.river} testID="town-river">
          <Image source={require('../../assets/controls/river.png')} accessible={false} style={styles.picture} />
        </View>
        <View style={styles.figures}>
          <Txt style={styles.population}>{c.population(town)}</Txt>
          <Txt style={styles.area}>{c.area(town.area)}</Txt>
        </View>
      </View>
      <Txt>{c.about}</Txt>
      <Overline color={UI.amber}>{c.districts}</Overline>
      {town.districts.map(d => (
        <Card key={d.id} testID={'district-' + d.id}>
          <Txt style={styles.name}>{d.name}</Txt>
          <Txt dim>{c.type(d.kind)} · {c.area(d.area)}</Txt>
          <Txt dim>{c.population(d)}</Txt>
          <View style={styles.bar}>
            {d.shares.map((value, i) => <View key={i} style={{ flex: value, backgroundColor: colors[i] }} />)}
          </View>
          <View style={styles.legend}>
            {d.shares.map((value, i) => (
              <View style={styles.key} key={i}>
                <View style={[styles.dot, { backgroundColor: colors[i] }]} />
                <Txt dim style={styles.label}>{c.share(i, value)}</Txt>
              </View>
            ))}
          </View>
        </Card>
      ))}
      <Txt dim>{c.method}</Txt>
      <Txt dim>{c.sources}</Txt>
      <Txt dim testID="town-attribution">{T.about.map}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  panorama: { borderRadius: R.card, borderColor: UI.line, borderWidth: 1, overflow: 'hidden', backgroundColor: UI.panel },
  river: { width: '100%', aspectRatio: 360 / 92 },
  picture: { width: '100%', height: '100%' },
  figures: { padding: G.m, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: G.xs },
  population: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  area: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: UI.green },
  name: { fontWeight: '600' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row', marginVertical: G.xs },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: G.m, rowGap: G.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
});
