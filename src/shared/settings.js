export function getSettings() {
  if (typeof globalThis !== 'undefined' && globalThis.SCRAPER_SETTINGS) {
    return globalThis.SCRAPER_SETTINGS;
  }
  return {};
}

export async function onSettings() {
  return [
    { type: 'header', label: 'TMDB' },
    {
      type: 'text',
      key: 'tmdbApiKey',
      label: 'Свой TMDB API Key (необязательно)',
      placeholder: 'Оставьте пустым, чтобы использовать ключ Nuvio',
      description: 'Используется для получения русского названия, года и длительности фильма.',
      isPassword: true
    },
    { type: 'header', label: 'Фильтры и качество' },
    {
      type: 'toggle',
      key: 'strictYear',
      label: 'Строгий фильтр по году (для фильмов)',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'maxQuality',
      label: 'Приоритетное разрешение',
      options: [
        { label: 'До 1080p (рекомендуется)', value: '1080' },
        { label: 'До 4K (2160p)', value: '4k' },
        { label: 'До 720p', value: '720' }
      ],
      defaultValue: '1080'
    }
  ];
}
