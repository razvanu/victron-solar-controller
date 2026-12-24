# LUNA2000 pe Cerbo GX (doar afișare)

Arată bateria Huawei LUNA2000 pe Cerbo ca baterie separată: SOC, putere, tensiune și curent. Datele vin din Home Assistant, la 30 de secunde. Flow-ul nu comandă LUNA, Victron sau Home Assistant.

```text
LUNA2000 → Home Assistant (Huawei Solar) → Node-RED pe Cerbo (doar GET) → baterie virtuală → ecran Cerbo / VRM
```

## Ce trebuie verificat înainte

Pe Cerbo: **Settings → System setup → Battery monitor**. Trebuie să fie ales **explicit** shunt-ul (BMV) sau bateria Hailei, **nu „Automatic”**.

- Cu alegere explicită, LUNA nu poate deveni bateria sistemului.
- Pe „Automatic”, Venus OS preferă o baterie cu BMS, deci Hailei. Dacă Hailei dispare de pe CAN, poate alege altă baterie, inclusiv LUNA. ESS ar vedea atunci SOC-ul greșit.

Verifică și **Settings → DVCC → Controlling BMS**: trebuie să rămână Hailei. Flow-ul nu publică limite BMS (`/Info/*`), iar Venus OS consideră BMS doar o baterie care publică `/Info/MaxChargeVoltage`.

Ai nevoie de `@victronenergy/node-red-contrib-victron` cu opțiunea **Start disconnected** la Virtual Device (testat cu 1.7.27).

## Instalare

1. În Node-RED pe Cerbo: ☰ → **Import** → `flows/luna2000-cerbo-display.json` → **Import**.
2. Dublu-clic pe numele tab-ului **LUNA2000 → Cerbo (doar afișare)** → **Environment Variables**:
   - `LUNA_HA_URL`: adresa Home Assistant, de exemplu `http://HOME_ASSISTANT_IP:8123`;
   - `LUNA_HA_TOKEN`: un token Home Assistant de durată lungă. Ajunge un utilizator **fără drept de administrator**.
3. **Deploy → Modified Flows**, ca celelalte tab-uri (senzorii BTHome) să nu repornească.
4. După circa 30 de secunde, nodul „Verifică și convertește” arată SOC, putere și tensiune, iar pe Cerbo apare **LUNA2000 (Huawei)** în lista de dispozitive.

Entitățile citite sunt în nodul „Pregătește citirea din HA”:

| Valoare | Entitate |
| --- | --- |
| SOC | `sensor.batteries_state_of_capacity_2` |
| Putere (+ încărcare, − descărcare) | `sensor.battery_2_charge_discharge_power` |
| Tensiune | `sensor.battery_2_bus_voltage` |

Curentul este calculat din putere și tensiune.

## Ce face când lipsesc datele

Dacă nu primește date bune timp de 3 minute (HA oprit, LUNA indisponibilă, token greșit), LUNA dispare de pe Cerbo și revine singură. La fel dacă niciuna dintre valori nu s-a schimbat în ultimele 6 ore. Așa nu rămân pe ecran valori vechi.

## Limitări

- Cardul principal „Battery” și SOC-ul sistemului rămân ale bateriei Victron. LUNA nu se adună la ele.
- Tensiunea afișată este cea de înaltă tensiune a LUNA (sute de volți). E normal.

## Dezinstalare

Șterge sau dezactivează tab-ul, apoi **Deploy → Modified Flows**. Dispozitivul dispare de pe Cerbo; în lista de dispozitive poate rămâne ca deconectat până îl elimini.
