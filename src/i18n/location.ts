// Реплики по адресу. В журнале остаются дословные ответы, включая ошибочные.
export const location = {
  visitor: { caller: 'знакомая в гостях', as: 'f', patient: { m: 'знакомый', f: 'знакомая' }, picture: 'young' },
  grandson: { caller: 'внук в гостях', as: 'm', patient: { m: 'дедушка', f: 'бабушка' }, picture: 'teen' },
  guest: 'Я в гостях, номера дома не знаю. Сейчас спрошу у соседей.',
  stranger: 'Я здесь впервые. Сейчас спрошу, какой дом.',
  check: (street: string, house: string) => `${street}, вроде дом ${house}… Могу ошибаться.`,
  back: (street: string, house: string) => `Теперь знаю точно. ${street}, дом ${house}.`,
} as const;
