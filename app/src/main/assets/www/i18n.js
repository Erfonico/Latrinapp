// Testi in italiano e inglese: la lingua segue quella del telefono.
(function (root) {
  const TEXTS = {
    it: {
      searchingGps: 'Cerco la tua posizione…', searching: 'Cerco i bagni…', none: 'Nessun bagno entro 1 km',
      allClosed: 'Bagni vicini tutti chiusi', arrived: 'Sei arrivato', offMap: 'Fuori mappa: rimpicciolisci', go: 'Vai', recenter: 'Riposiziona', stop: 'Ferma', follow: 'Segui le frecce',
      routing: 'Calcolo il percorso…', routeError: 'Percorso non disponibile: riprova',
      onMap: 'Eccolo sulla mappa', noData: 'Elenco dei bagni non disponibile',
      denied: 'Permesso posizione negato', off: 'Posizione disattivata',
      nearest: 'Torna al più vicino', retry: 'Riprova', settings: 'Apri impostazioni', metres: 'metri',
      noMap: 'Questo telefono non riesce a disegnare la mappa.',
      download: 'Non riesco a scaricare i bagni: controlla la connessione.',
      open: 'Aperto', closed: 'Chiuso', maybeOpen: 'Probabilmente aperto', maybeClosed: 'Probabilmente chiuso',
      check: 'Controlla su Google Maps', unknown: 'Orari sconosciuti',
      publicToilet: 'Bagno pubblico', toiletIn: (p) => 'Bagno in ' + p.toLowerCase(),
      free: 'Gratis', paid: 'A pagamento', wheelchair: 'Accessibile in carrozzina',
      customers: 'Solo clienti', askCustomers: 'Forse solo clienti: chiedi', unconfirmed: 'Bagno non confermato: chiedi', hours: 'Orari: ',
      places: { bar: 'Bar', cafe: 'Caffè', restaurant: 'Ristorante', fast_food: 'Fast food', pub: 'Pub',
        fuel: 'Distributore', library: 'Biblioteca', station: 'Stazione', mall: 'Centro commerciale',
        supermarket: 'Supermercato', museum: 'Museo', other: 'Locale' }
    },
    en: {
      searchingGps: 'Finding your location…', searching: 'Looking for toilets…', none: 'No toilets within 1 km',
      allClosed: 'All nearby toilets are closed', arrived: 'You are there', offMap: 'Off the map: zoom out', go: 'Go', recenter: 'Recenter', stop: 'Stop', follow: 'Follow the arrows',
      routing: 'Calculating the route…', routeError: 'Route not available: try again',
      onMap: 'There it is on the map', noData: 'Toilet list not available',
      denied: 'Location permission denied', off: 'Location is off',
      nearest: 'Back to nearest', retry: 'Retry', settings: 'Open settings', metres: 'metres',
      noMap: 'This phone cannot draw the map.',
      download: 'Could not download the toilets: check your connection.',
      open: 'Open', closed: 'Closed', maybeOpen: 'Probably open', maybeClosed: 'Probably closed',
      check: 'Check on Google Maps', unknown: 'Hours unknown',
      publicToilet: 'Public toilet', toiletIn: (p) => 'Toilet in ' + p.toLowerCase(),
      free: 'Free', paid: 'Paid', wheelchair: 'Wheelchair accessible',
      customers: 'Customers only', askCustomers: 'May be customers only: ask', unconfirmed: 'Toilet not confirmed: ask', hours: 'Hours: ',
      places: { bar: 'Bar', cafe: 'Café', restaurant: 'Restaurant', fast_food: 'Fast food', pub: 'Pub',
        fuel: 'Petrol station', library: 'Library', station: 'Station', mall: 'Shopping centre',
        supermarket: 'Supermarket', museum: 'Museum', other: 'Venue' }
    }
  };
  const pick = (language) => TEXTS[/^it\b/i.test(language || '') ? 'it' : 'en'];
  if (typeof module !== 'undefined') module.exports = pick; else root.texts = pick;
})(this);
