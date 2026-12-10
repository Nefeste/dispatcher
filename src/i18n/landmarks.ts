import type { LandmarkKind } from '../map/landmarks';

export const LANDMARK_WORDS: Readonly<Record<LandmarkKind, string>> = {
  stop: 'у остановки',
  school: 'у школы',
  kindergarten: 'у детского сада',
  shop: 'у магазина',
  market: 'у рынка',
  pharmacy: 'у аптеки',
  park: 'у парка',
  bridge: 'у моста',
  metro: 'у станции метро',
};
