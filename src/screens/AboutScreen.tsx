// Реальные улицы и вымышленные учреждения (ADR 0004), предупреждение об игре (ADR 0007).
import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { T } from '../i18n';
import { GLASS, UI } from '../scenes/palette';
import { ActionIcon } from '../ui/ActionIcon';
import { Button, Card, Overline, Row, Screen, Txt } from '../ui/kit';
import { G, R } from '../ui/theme';
import { Logo } from './TitleScreen';
import { Town } from './Town';

export function AboutScreen({ onBack, onReport }: { onBack: () => void; onReport: () => void }) {
  const [city, setCity] = useState(false);
  const a = T.about;
  return (
    <Screen title={a.title} scrollID="about-scroll"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="about-back" />}>
      <View style={styles.cover}>
        <Image source={require('../../assets/controls/center.png')} style={styles.sky} accessible={false} fadeDuration={0} />
        <View style={styles.brand}>
          <Logo size={29} />
          <Txt dim testID="about-version">{a.version}</Txt>
        </View>
        <View style={styles.story}>
          <Txt>{a.what}</Txt>
          <Txt dim>{a.studio}</Txt>
        </View>
      </View>
      <Card accent={UI.red} style={styles.warning}>
        <ActionIcon name="pulse" color={UI.red} size={23} />
        <Txt style={styles.alert} testID="about-not-training">{a.notTraining}</Txt>
      </Card>
      <Row style={styles.link} onPress={() => setCity(true)} label={T.town.open} testID="about-town">
        <ActionIcon name="map" color={UI.green} size={24} />
        <View style={styles.copy}>
          <Txt style={styles.linkTitle}>{T.town.open}</Txt>
          <Txt dim>{T.town.name}</Txt>
        </View>
        <ActionIcon name="next" color={UI.green} size={18} />
      </Row>
      <Button icon="message" label={a.report} kind="ghost" onPress={onReport} testID="about-report" />
      <Card>
        <Overline color={UI.amber}>{a.changes}</Overline>
        <Txt dim>{a.latest}</Txt>
      </Card>
      <Overline color={UI.amber}>{a.rules}</Overline>
      <Txt>{a.fictional}</Txt>
      <Txt dim>{a.clinic}</Txt>
      <Overline color={UI.amber}>{a.city}</Overline>
      <Txt dim testID="about-osm">{a.map}</Txt>
      <Txt dim>{T.town.sources}</Txt>
      <Overline color={UI.amber}>{a.music}</Overline>
      <Txt>{a.themes}</Txt>
      <Txt dim>{a.instruments}</Txt>
      <Txt dim selectable>{a.licenses}</Txt>
      <Overline color={UI.amber}>{a.sourcesHead}</Overline>
      <Txt dim>{a.medicine}</Txt>
      <Card>
        {a.sources.map((x, i) => (
          <View key={x} style={[styles.entry, i > 0 && styles.divider]}>
            <Txt dim style={styles.no}>{String(i + 1).padStart(2, '0')}</Txt>
            <Txt dim style={styles.copy}>{x}</Txt>
          </View>
        ))}
      </Card>
      {city ? <Town close={() => setCity(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', borderRadius: R.card + 4, borderWidth: 1, backgroundColor: UI.panel, borderColor: UI.line, borderTopColor: GLASS.edge },
  sky: { position: 'absolute', width: '100%', height: 94, resizeMode: 'stretch' },
  brand: { alignItems: 'flex-start', justifyContent: 'center', minHeight: 94, padding: G.m, gap: 5 },
  story: { padding: G.m, gap: G.s, borderTopColor: UI.line, borderTopWidth: 1, backgroundColor: GLASS.window },
  warning: { flexDirection: 'row', alignItems: 'flex-start', gap: G.s, padding: G.m, backgroundColor: GLASS.window },
  alert: { flex: 1, fontSize: 15, lineHeight: 21 },
  link: { flexDirection: 'row', alignItems: 'center', gap: G.m, borderTopColor: GLASS.edge },
  linkTitle: { fontWeight: '600' },
  copy: { flex: 1 },
  entry: { flexDirection: 'row', gap: G.m },
  divider: { borderTopWidth: 1, borderColor: UI.line, paddingTop: G.s, marginTop: G.xs },
  no: { color: UI.green, fontWeight: '600' },
});
