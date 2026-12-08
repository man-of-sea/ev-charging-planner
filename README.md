# EV Charging Planner

Aplikacja webowa pomagająca zaplanować ładowanie samochodu elektrycznego w Wielkiej Brytanii wtedy, gdy w sieci jest najwięcej czystej energii. Dane o miksie energetycznym pochodzą z publicznego [Carbon Intensity API](https://carbonintensity.org.uk/) (National Grid ESO).

Aplikacja ma trzy widoki:

- **Energy Mix** - średni udział poszczególnych źródeł energii dla dzisiaj, jutra i pojutrza (czas UK) wraz z procentem czystej energii.
- **Best Window** - najczystsze okno ładowania o długości 1-6 h w ciągu najbliższych 48 h.
- **Reservations** - rezerwacja ładowarki w kalendarzu, lista własnych rezerwacji i ich anulowanie.

## Wdrożenie

- Aplikacja: https://ev-charging-planner-blue.vercel.app
- Repozytorium: https://github.com/man-of-sea/ev-charging-planner
- Baza danych: PostgreSQL hostowany na [Neon](https://neon.tech)

Monorepo z dwiema niezależnymi aplikacjami: `backend/` i `frontend/`.

## Stos technologiczny

| Warstwa  | Technologie |
|----------|-------------|
| Backend  | Node.js 24, TypeScript, Express 5, Zod, Luxon, node-postgres |
| Baza     | PostgreSQL na Neon (z rozszerzeniem `btree_gist`) |
| Frontend | React 19, Vite, TypeScript, TanStack Query, React Router, Recharts, FullCalendar, Tailwind CSS |
| Testy    | Vitest |

## Struktura repozytorium

```
ev-charging-planner/
  backend/
    db/migrations/      # migracje SQL (schemat + dane startowe)
    src/
      energy/           # klient Carbon Intensity, agregacja miksu, najlepsze okno
      reservations/     # routes -> service -> repo
      db/               # pula połączeń i runner migracji
      app.ts            # definicja endpointów i middleware
      config.ts         # walidacja zmiennych środowiskowych
      errors.ts         # AppError i globalny handler błędów
  frontend/
    src/
      api/              # klient HTTP, typy, hooki TanStack Query
      features/         # mix/, window/, reservations/
      lib/              # obsługa czasu UK, identyfikator użytkownika
      test/             # wspólna konfiguracja testów (msw, render z routerem)
```

## Uruchomienie lokalne

### Wymagania

- Node.js 24.x
- PostgreSQL (dowolna nowsza wersja; użytkownik musi móc wykonać `CREATE EXTENSION btree_gist`)

### 1. Baza danych

Lokalny PostgreSQL:

```bash
createdb ev_charging
```

Można też użyć bazy na Neon (np. osobnej gałęzi do developmentu) - wtedy jako `DATABASE_URL` wystarczy wkleić connection string z panelu Neon (z `?sslmode=require`).

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
```

Uzupełnij `.env`:

```
DATABASE_URL=postgres://user:password@localhost:5432/ev_charging
PORT=3000
FRONTEND_ORIGIN=http://localhost:5173
```

`FRONTEND_ORIGIN` może zawierać kilka adresów oddzielonych przecinkami (CORS).

Następnie:

```bash
npm run migrate     # tworzy tabele i dodaje 3 przykładowe ładowarki
npm run dev         # serwer na http://localhost:3000 (tsx watch)
```

Sprawdzenie: `GET http://localhost:3000/api/health` -> `{"status":"ok"}`.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev         # http://localhost:5173
```

Adres API jest brany z `VITE_API_URL` (domyślnie w `.env.development`: `http://localhost:3000`).

### Testy

```bash
cd backend
npm run test:unit

cd ../frontend
npm test -- --run
```

### Build produkcyjny

```bash
# backend
npm run build && npm run migrate:prod && npm start

# frontend
npm run build       # wynik w frontend/dist
```

Frontend zawiera `vercel.json` z rewrite na `index.html`, więc routing po stronie klienta działa po wdrożeniu na Vercel.

## API

| Metoda | Ścieżka | Opis |
|--------|---------|------|
| GET    | `/api/health` | Status serwera |
| GET    | `/api/energy/mix` | Średni miks energii dla 3 dni (czas UK) |
| GET    | `/api/energy/best-window?hours=1..6` | Najczystsze okno ładowania w ciągu 48 h |
| GET    | `/api/chargers` | Lista ładowarek |
| GET    | `/api/chargers/:id/bookings?from=&to=` | Zajęte terminy ładowarki w zakresie (z flagą `mine`) |
| GET    | `/api/reservations` | Aktywne rezerwacje użytkownika |
| POST   | `/api/reservations` | Nowa rezerwacja `{ chargerId, start, hours }` |
| DELETE | `/api/reservations/:id` | Anulowanie rezerwacji |

Endpointy rezerwacji identyfikują użytkownika nagłówkiem `X-User-Id` (UUID).

Wszystkie błędy mają jednolity format:

```json
{ "error": { "code": "SLOT_TAKEN", "message": "...", "details": [ ... ] } }
```

## Najważniejsze decyzje projektowe

**Czas liczony w strefie Europe/London.** API zwraca sloty w UTC, ale "dzień" dla użytkownika to doba w czasie brytyjskim. Granice dni są wyznaczane w `Europe/London` przez Luxon, dzięki czemu poprawnie obsługiwane są dni zmiany czasu (46 lub 50 slotów zamiast 48). Frontend również wyświetla i przyjmuje godziny w czasie UK, a do API wysyła UTC.

**Czysta energia = biomasa, atom, woda, słońce, wiatr.** `cleanPerc` to suma udziałów tych źródeł w danym slocie.

**Walidacja na granicach systemu.** Zmienne środowiskowe, odpowiedzi zewnętrznego API, parametry zapytań i ciała żądań są walidowane przez Zod. Niepoprawna konfiguracja zatrzymuje serwer przy starcie, a nieoczekiwany format danych z Carbon Intensity nie przedostaje się dalej.

**Najlepsze okno - przesuwane okno w O(n).** `findBestWindow` liczy sumę kroczącą `cleanPerc` po kolejnych slotach. Okno jest resetowane, gdy między slotami jest luka, więc wynik nigdy nie obejmuje brakujących danych. Przy remisie wygrywa wcześniejsze okno.

**"Dwa kolejne dni" = 48 h od teraz.** Wyszukiwanie zaczyna się od najbliższej pełnej półgodziny (okno, które już się zaczęło, nie ma sensu jako propozycja ładowania) i obejmuje kolejne 48 h. Okno może więc przechodzić przez północ. Odpowiedź zawiera też faktycznie przeszukany zakres (`searched`), bo prognoza nie zawsze sięga pełnych 48 h.

**Niepełne dane z API.** Każdy dzień w `/api/energy/mix` ma `slotCount`, `expectedSlotCount` i `complete`, a dzień bez danych zwraca `mix: null` zamiast zer. Frontend oznacza dni z niepełną prognozą, więc średnie nie udają pełnych. Z tego samego powodu etykietę "Cleanest" dostaje najczystszy z dni kompletnych: dzień, dla którego prognoza obejmuje np. tylko kilka nocnych godzin, nie jest porównywalny z pełnymi dobami (dopiero gdy żaden dzień nie jest kompletny, porównywane są wszystkie). Gdy dane nie wystarczają na okno żądanej długości, API odpowiada `422 NOT_ENOUGH_DATA`.

**Brak nakładających się rezerwacji gwarantuje baza.** Rezerwacja przechowuje okres jako `tstzrange`, a ograniczenie `EXCLUDE USING gist (charger_id WITH =, period WITH &&) WHERE (status = 'active')` uniemożliwia dwie aktywne rezerwacje tej samej ładowarki w nakładającym się czasie. Serwis dodatkowo sprawdza konflikty przed `INSERT`, żeby zwrócić czytelny błąd `409 SLOT_TAKEN` z listą kolidujących terminów, a w razie wyścigu (błąd Postgresa `23P01`) zwraca ten sam błąd.

**Reguły rezerwacji po stronie serwera.** Rezerwacja trwa 1-6 pełnych godzin, nie może zaczynać się w przeszłości, zaczyna się o :00 lub :30 (zgodnie z półgodzinnymi slotami prognozy) i nie dalej niż 30 dni do przodu. Frontend ogranicza wybór (np. kalendarz nie pozwala zaznaczyć przeszłości), ale źródłem prawdy jest backend.

**Anulowanie jako zmiana statusu.** Rezerwacje nie są usuwane, tylko oznaczane jako `cancelled`; ograniczenie wykluczające dotyczy wyłącznie aktywnych, więc zwolniony termin można od razu zarezerwować ponownie. Anulowanie jest idempotentne, a zakończonej rezerwacji nie można anulować.

**Warstwy w module rezerwacji.** `routes` (HTTP i walidacja) -> `service` (reguły biznesowe, mapowanie na DTO) -> `repo` (SQL). Reguły czasowe (`computeReservationWindow`) przyjmują `now` jako parametr, co ułatwia testowanie.

**Własny prosty runner migracji.** Pliki `db/migrations/*.sql` są wykonywane w kolejności nazw, każdy w osobnej transakcji, a zastosowane migracje są zapisywane w tabeli `schema_migrations`.

**Stan serwera po stronie klienta w TanStack Query.** Hooki w `api/queries.ts` odpowiadają za pobieranie i cache; po utworzeniu lub anulowaniu rezerwacji odpowiednie zapytania są unieważniane, więc kalendarz i lista odświeżają się same.

**Anonimowy użytkownik zamiast logowania.** Zadanie nie wymaga kont, więc przy pierwszej wizycie frontend generuje UUID, trzyma go w `localStorage` i wysyła w nagłówku `X-User-Id`. To wystarcza, żeby "moje rezerwacje" działały, bez dokładania uwierzytelniania. Świadomy kompromis: to nie jest zabezpieczenie, tylko identyfikator.

## Co jest testowane i dlaczego

Testy skupiają się na tym, w czym błąd jest najłatwiejszy do popełnienia, a najtrudniejszy do zauważenia, czyli na obliczeniach na danych czasowych, oraz na tym, co użytkownik widzi, gdy coś pójdzie nie tak.

### Backend

- **`mix.test.ts` - agregacja dzienna.** Sprawdza średnie i zaokrąglanie, przypisanie slotów do właściwego dnia UK przy północy w czasie letnim (BST = UTC+1), liczbę slotów w dni zmiany czasu (46 wiosną, 50 jesienią) oraz zachowanie dla dni niepełnych i pustych. Błąd strefy czasowej przesunąłby dane o godzinę i wyglądałby wiarygodnie, więc tylko test go wyłapie.
- **`window.test.ts` - najlepsze okno.** Sprawdza znalezienie okna w środku danych, okno przechodzące przez północ (GMT i BST), pomijanie okien przechodzących przez lukę w danych, remis (wygrywa wcześniejsze), brak wystarczających danych oraz skrajne długości 1 h i 6 h. To serce funkcji "kiedy ładować" i ma najwięcej przypadków brzegowych.

Funkcje są czyste (przyjmują sloty, zwracają wynik), więc testy nie potrzebują sieci ani bazy.

### Frontend

Vitest + Testing Library w jsdom, a API jest mockowane przez msw na poziomie sieci, więc testowany jest prawdziwy klient HTTP i hooki TanStack Query, a nie ich zaślepki. Nieobsłużone zapytanie kończy test błędem.

- **`time.test.ts` - konwersja czasu UK <-> UTC.** Formularz działa w czasie brytyjskim, a API w UTC. Pomyłka o godzinę zarezerwowałaby inny termin niż ten, który użytkownik widzi, dlatego sprawdzane są oba kierunki zimą (GMT) i latem (BST), przejście przez północ oraz niepoprawne dane.
- **`client.test.ts` - klient API.** Wszystkie komunikaty błędów w UI powstają z `ApiError`, więc test sprawdza mapowanie odpowiedzi błędu (z `details`), odpowiedź `204`, odpowiedź bez JSON-a, brak połączenia oraz stały nagłówek `X-User-Id`.
- **`ReservationPage.test.tsx` - rezerwacje.** Rezerwacja wybranej ładowarki z terminem z URL, czytelny komunikat przy zajętym terminie (`409 SLOT_TAKEN` z kolidującą rezerwacją), odrzucenie terminu w przeszłości bez wysyłania zapytania oraz anulowanie z potwierdzeniem (i brak anulowania po odmowie). Sam kalendarz FullCalendar jest zamockowany, bo to zewnętrzny komponent.
- **`WindowPage.test.tsx` - najlepsze okno.** Wynik z początkiem, końcem i udziałem czystej energii, zapytanie o wybraną długość, przyjazny komunikat przy `NOT_ENOUGH_DATA` oraz przejście do rezerwacji z wypełnionym terminem.
- **`MixPage.test.tsx` - miks energetyczny.** Wyróżnienie tylko najczystszego dnia (i pominięcie dnia z niepełną prognozą), oznaczenie niepełnej prognozy i dnia bez danych oraz komunikat przy niedostępnym API.

## Dodatki od siebie

- **Kalendarz połączony z formularzem.** Zaznaczenie przedziału w kalendarzu (FullCalendar, widok godzinowy) wypełnia formularz rezerwacji; własne rezerwacje są wyróżnione kolorem, cudze widoczne jako zajęte (bez ujawniania, czyje).
- **Przejście "znalazłem okno -> rezerwuję".** Z widoku Best Window można jednym kliknięciem przejść do rezerwacji z wypełnioną datą i długością (parametry `start` i `hours` w URL, więc link da się też zapisać lub wysłać).
- **Konkretne komunikaty o konflikcie.** Przy zajętym terminie API zwraca `409 SLOT_TAKEN` wraz z listą kolidujących rezerwacji, a UI mówi, który termin koliduje, zamiast ogólnego "błąd".
- **Cache prognozy (30 min) z awaryjnym fallbackiem.** Mniej zapytań do zewnętrznego API, a gdy ono nie odpowiada (timeout 8 s lub błąd), serwer zwraca ostatnie zapisane dane; dopiero przy pustym cache odpowiada `503 UPSTREAM_UNAVAILABLE`.
- **Gwarancja braku nakładania się na poziomie bazy** (`EXCLUDE` + `btree_gist`), odporna także na równoległe żądania, a nie tylko sprawdzenie w kodzie.
- **Poprawna obsługa zmiany czasu** w agregacji dziennej, wyszukiwaniu okna i wyświetlaniu godzin (z oznaczeniem GMT/BST), pokryta testami.
- **Jednolity format błędów** w API i odpowiadająca mu klasa `ApiError` na froncie.
