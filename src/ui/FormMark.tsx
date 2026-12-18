import React from 'react';
import { StyleSheet, View } from 'react-native';
import { T } from '../i18n';
import { FORM, UI } from '../scenes/palette';
import type { ReviewRow } from '../state/reviewView';
import { Txt } from './kit';

/** Буква формы в кружке: цвет и буква — цвет не единственный знак. */
export function FormMark({ form }: { form: ReviewRow['decided'] }) {
  const color = form === 'emergency' ? FORM.emergency : form === 'urgent' ? FORM.urgent : UI.dim;
  return (
    <View style={[styles.form, { borderColor: color }]}>
      <Txt style={[styles.formText, { color }]}>{form ? T.review.form[form] : '·'}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  formText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
});
