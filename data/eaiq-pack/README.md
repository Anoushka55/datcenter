# EAiQ demo data pack

**Which surface each file feeds**

| File | Surface |
| --- | --- |
| `COBie_DC01_handover.xlsx` | Command Centre twin. Data centre only. |
| `maximo_extract/` | Enterprise Asset Intelligence. Airport portfolio. |
| `COBie_T2_PierB_handover.xlsx` | Enterprise Asset Intelligence, second document source. |
| `telemetry_replay.json` | Both, over SSE. |

All costs are INR. No USD or dollar symbols anywhere in the pack.

**Everything here is synthetic.** No real airport, operator, vendor or asset is
represented. Vendor names are invented. Every file is safe to show.

Three datasets, one per beat of the live demo.

---

## 1. `maximo_extract/` — what arrives through the connector

A synthetic IBM Maximo extract for a three-terminal airport. Real Maximo table
and column names throughout, because a Maximo team recognises them on sight.

| Table | Rows | Holds |
| --- | --- | --- |
| LOCATIONS | 175 | Site → terminal → pier → level → room, plus storerooms |
| ASSET | 3,754 | HVAC, vertical transport, baggage, boarding, security, IT, GSE |
| ASSETANCESTOR | 874 | Flattened hierarchy for cost roll-up |
| CLASSSTRUCTURE | 100 | Three-level classification tree |
| ASSETSPEC | 2,096 | Nameplate attributes against the classification |
| WORKORDER | 7,690 | 18 months of PM and corrective history |
| LABTRANS | 5,893 | Labour booked to work orders |
| MATUSETRANS | 2,600 | Materials issued to work orders |
| PM | 1,594 | Maintenance schedules with next due dates |
| JOBPLAN / JOBTASK | 23 / 115 | Standard work content and tasks |
| ITEM | 444 | Spares and consumables, including washroom and cleaning lines |
| INVENTORY / INVBALANCES | 924 / 924 | Stock position by storeroom, with reorder points |
| METER / ASSETMETER | 8 / 680 | Meter definitions and readings |
| FAILURECODE | 29 | Problem and cause hierarchy |

**`SITEID` is on every table.** Nearly every Maximo table is site-scoped and
joins that ignore it are the commonest integration bug. The extract includes 40
assets at a second site deliberately reusing asset numbers from the first, so
that mistake shows up immediately if it is made.

### Planted data quality problems

The reconciliation report has to find something real or the demo beat is
pointless. These are deliberate:

| Finding | Count |
| --- | --- |
| Assets with no LOCATION | 180 |
| Assets in DECOMMISSIONED locations | 26 |
| Assets sharing one default serial number | 14 |
| Assets with no CLASSSTRUCTUREID | 95 |
| Assets naming a PARENT that does not exist | 31 |
| Assets with an INSTALLDATE in the future | 12 |
| Assets with no serial number | 58 |
| Work orders against an asset that does not exist | 120 |
| Asset numbers reused across two sites | 40 |
| Stock lines below reorder point | 69 |

Each one is a sentence a client recognises. The decommissioned-location finding
in particular tends to land, because it means either the asset moved and nobody
updated it, or the location was closed with equipment still in it.

---

## 2. `COBie_DC01_handover.xlsx` — what builds the Command Centre twin

A data centre building: 4 floors, 43 spaces including 4 data halls, 23 equipment
types, 503 components, 13 systems, 142 connections tracing the power chain from
transformer to rack PDU and the cooling chain from chiller to CRAH, 56
assemblies, 103 attributes, 490 coordinates.

Six planted validation failures, including a hall-3 extension referencing a
floor that was never issued, two fan wall units from a value engineering change
that reached site but not the model, and six branch circuit meters with no
serial number — which matter more than the count suggests, because branch
metering is what makes per-rack energy attribution possible.

The Issue sheet names five of them itself, which is what a good contractor does
at handover.

---

## 3. `COBie_T2_PierB_handover.xlsx` — a terminal handover, EAI side

A COBie handover workbook for Terminal 2, Pier B: an eight-gate pier with a
plant level and a comms room, so one file serves both the airport and the data
centre narratives. 18 worksheets, in COBie order.

| Sheet | Rows | Sheet | Rows |
| --- | --- | --- | --- |
| Contact | 6 | Spare | 16 |
| Facility | 1 | Resource | 8 |
| Floor | 4 | Job | 14 |
| Space | 56 | Impact | 4 |
| Zone | 9 | Document | 10 |
| Type | 16 | Attribute | 100 |
| Component | 142 | Coordinate | 129 |
| System | 11 | Issue | 4 |
| Assembly | 6 | Connection | 30 |

Cross-references resolve properly: Component → Type, Component → Space, Space →
Floor, Zone → Spaces, System → Components, Assembly → parent and children,
Attribute and Coordinate → sheet and row.

### Planted validation failures

- A space referencing floor `B-L02-Mezzanine`, absent from the Floor sheet —
  a late design change that never reached the floor schedule
- 3 conveyors placed in space `L00-Baggage-transfer-01`, absent from Space
- 2 ground power units referencing type `TYP-GPU-400HZ`, absent from Type —
  supplied under a separate airfield package
- 7 displays with no serial number and no warranty start date
- Component `B-ESC-003` appearing twice from two federated models
- System `SYS-PCA-B` listing 3 components absent from Component

The Issue sheet names four of these itself, which is realistic: a good
contractor flags its own gaps at handover.

---

## 4. `telemetry_replay.json` — the live feed

A deterministic 20-minute replay: 14 points, 240 frames at 5-second intervals,
8 scripted events. Stream it over SSE.

Two situations develop:

**Escalator bearing, ticks 60–150.** Vibration and bearing temperature rise
together over seven minutes. That pairing is the signature of bearing wear
rather than a loose sensor, which is the point: the platform can say why it
thinks so. A work order against job plan `JP-ESC-M` is proposed at tick 152.

**CRAH failure, ticks 170–190.** One unit stops, supply temperature climbs,
and from tick 174 the rack inlet temperatures follow it. The affected racks
carry a named service, so the impact traverses from a mechanical failure to a
business consequence — which is the whole thesis in one event.

Each frame carries readings for every point plus any events firing at that
tick. Events have a level (`info`, `warning`, `critical`, `action`) and the
assets they concern; the two critical ones carry a narrative line explaining
the reasoning.

Deterministic by design. A demo that can fail unpredictably in the room is not
worth the realism.

---

## Regenerating

```
python3 gen_cobie_dc.py  # the data centre COBie workbook
python3 gen_cobie.py     # the airport pier COBie workbook
python3 gen_maximo.py    # the Maximo extract and the telemetry replay
```

Both are seeded, so output is identical every run. Change the seed at the top
of either file for a different estate of the same shape.
