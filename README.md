# Miker Player

Odtwarzacz muzyki z plików lokalnych na Androida i iPhone’a. Bez konta, reklam i internetu.
Expo SDK 58, React Native, TypeScript, SQLite. PM MIKER STUDIO.

## Jak dostać aplikację na telefon

### Android bez komputera (GitHub)

1. Wgraj cały projekt do repozytorium na GitHubie (gałąź `main`).
2. Otwórz zakładkę **Actions**. Budowanie rusza samo, trwa zwykle kilkanaście do kilkudziesięciu minut.
3. Wejdź w zakończone zadanie i pobierz **MikerPlayer-APK**.
4. Rozpakuj ZIP na telefonie i otwórz plik `.apk`. Android poprosi o zgodę na instalację z tego źródła.

Ten APK jest podpisany kluczem testowym: do własnego użytku, nie do sklepu.

### Android i iPhone przez Expo (EAS)

Potrzebne jest darmowe konto na expo.dev i komputer z Node.js 22.

```
npm install
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile apk      # APK do instalacji
npx eas-cli@latest build --platform android --profile sklep    # AAB do Google Play
npx eas-cli@latest build --platform ios --profile iphone       # iPhone (wymaga Apple Developer)
npx eas-cli@latest build --platform ios --profile sklep        # App Store / TestFlight
```

Instalacja na iPhonie wymaga płatnego konta Apple Developer. To zasada Apple, nie tego projektu.

### Lokalnie na komputerze

```
npm install
npx expo run:android --variant release     # potrzebne Android Studio
npx expo run:ios --configuration Release   # potrzebny Mac z Xcode; darmowe Apple ID wystarczy na 7 dni
```

AAB lokalnie: `npx expo prebuild -p android`, potem `cd android && ./gradlew bundleRelease`.
Przed publikacją w sklepie ustaw własny klucz podpisu.

Aplikacja **nie działa w Expo Go**, bo zawiera własny moduł natywny korektora.
`npm run web` pokazuje sam podgląd interfejsu, bez korektora i folderów.

## Budowa projektu

| Katalog | Zawartość |
| --- | --- |
| `src/app` | ekrany (7 zakładek, odtwarzacz, kolejka, korektor, historia, edycja) |
| `src/ui` | wspólne elementy interfejsu, motywy |
| `src/player` | silnik: `engine.ts` (granie, tło, crossfade), `queue.ts`, `dsp.ts`, presety |
| `src/data` | baza SQLite, import, biblioteka, ustawienia |
| `src/tags` | odczyt tagów i okładek: ID3v1, ID3v2, MP4, FLAC, WAV |
| `modules/miker-dsp` | moduł natywny: korektor, wzmocnienie, widmo, płynna głośność |
| `tests` | testy logiki na prawdziwych plikach audio i symulacji odtwarzacza |

## Rozwiązania, które warto znać

- **Granie w tle.** Android: usługa pierwszoplanowa `mediaPlayback`. iOS: tryb tła `audio`. Obie rzeczy ustawia `app.json`.
- **Ekran blokady i słuchawki.** Przyciski „następny” i „poprzedni” obsługuje system, więc odtwarzacz dostaje zawsze trzy utwory: poprzedni, bieżący i następny.
- **Korektor.** iPhone: własne filtry wpięte w tor audio (10 pasm, półki basów i wysokich tonów, limiter). Android 9+: `DynamicsProcessing`, 10 pasm i limiter. Android 7–8: korektor systemowy, zwykle 5 pasm.
- **Crossfade.** Dwa odtwarzacze na zmianę. Głośność przesuwa kod natywny, bo Android w tle wstrzymuje zegary JavaScriptu.

## Ograniczenia platform

- **Android, wizualizacja** wymaga zgody na mikrofon. Tak system chroni podgląd dźwięku. Aplikacja nic nie nagrywa, a bez zgody działa wszystko inne.
- **iPhone, foldery** są kopiowane do aplikacji, bo zgoda na folder wygasa po jej zamknięciu. Android czyta foldery na miejscu.
- **Android, wybór folderu.** System nie pozwala wskazać całej pamięci ani głównego folderu Pobrane. Wybierz np. `Music` albo podfolder.
- **Pojedynczo wybrane pliki** są kopiowane na obu systemach, więc zajmują dodatkowe miejsce.
- **Edycja informacji** zmienia bibliotekę, a nie plik muzyczny.
- **Pliki z DRM** (stare zakupy iTunes `.m4p`, pobrane ze Spotify) nie zagrają w żadnym zewnętrznym odtwarzaczu.

## Lista do sprawdzenia na telefonie

1. Import kilku plików i całego folderu.
2. Granie przy wygaszonym ekranie przez co najmniej trzy utwory.
3. Przyciski na ekranie blokady i słuchawkach Bluetooth: pauza, następny, poprzedni dwa razy z rzędu.
4. Crossfade 5 s przy zablokowanym telefonie.
5. Korektor: Bass Boost w trakcie grania, potem wzmocnienie +6 dB.
6. Telefon przychodzący i odłączenie słuchawek: muzyka ma się zatrzymać.
7. Zamknięcie i ponowne otwarcie aplikacji: ta sama kolejka i miejsce.

## Testy

```
npm run check      # typy
npm test           # tagi, kolejka, silnik i biblioteka (wymaga ffmpeg)
npm run test:dsp   # korektor iOS: pomiar każdego pasma
```
