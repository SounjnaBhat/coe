# Holamaatu — Complete Project Technical Explanation & Presentation Guide

---

## 1. Executive Summary & 2-Minute Pitch

### The Core Problem in Agri-Tech AI
Most modern agricultural chatbots plug an LLM (such as GPT-4, Claude, or Gemini) directly into a chat interface. In agriculture, this is dangerous:
- **LLMs hallucinate numbers**: A hallucinated pesticide dosage (e.g., advising $250\text{ ml}$ instead of $25\text{ ml}$) can scorch an entire field, contaminate groundwater, or poison a farmer.
- **LLMs cannot reliably calculate physical balances**: They cannot accurately calculate cumulative thermal units (Growing Degree Days) or soil water depletion balances across a 120-day cropping cycle.
- **Connectivity gaps**: Smallholder farmers in rural Karnataka frequently operate in low-connectivity (2G/offline) environments where cloud-only LLMs fail.

### The Holamaatu Architectural Breakthrough
**Holamaatu (ಹೊಲಮಾತು)** is a hybrid, offline-resilient advisory system built specifically for maize farmers in North Karnataka (Dharwad district and surrounding agro-climatic zones).

Our core architectural principle is **Strict Decoupling of Linguistic Understanding from Agronomic Reasoning**:
1. **Probabilistic Natural Language Understanding (NLU)**: Handles messy human language (Kannada script, English, Romanized Kannada like *"neeru hakbeka?"*, and code-mixed speech). It maps utterances strictly to a structured `IntentFrame { intent, slots, confidence }`.
2. **Deterministic Biophysical Reasoning Engine (Zero LLM inference)**: Uses standard agricultural physics (FAO-56 single-bucket water balance, Hargreaves–Samani / Penman–Monteith $ET_0$, thermal GDD phenology) and official Package of Practices (UAS Dharwad & ICAR-IIMR).
3. **Guarded Expression Layer**: Generates human-friendly responses backed by strict **Grounding Guards** that check against an approved chemical whitelist (CIB&RC) and enforce 100% numerical consistency.
4. **Offline Resilience**: Rulepacks and parameters are schema-validated with Zod and pre-compiled at build time into an in-memory TypeScript knowledge base (`knowledge_compiled.ts`), packaged as a PWA and Android APK (`Holamaatu.apk`).

---

## 2. Slide-by-Slide Technical Breakdown

---

### Slide 1: Deterministic Reasoning Engine

#### A. Thermal Time & Soil Water Balance (Top-Left)
1. **Growing Degree Days (GDD) — Modified Baskerville-Emin Method**:
   $$\text{GDD} = \max\left(\frac{T'\max + T'\min}{2} - T_{\text{base}},\, 0\right)$$
   $$\text{where } T'\max = \min(T\max, 30), \quad T'\min = \max(T\min, 10), \quad T_{\text{base}} = 10^\circ\text{C}$$
   - **Why this formula?** Biological organisms respond to thermal heat accumulation rather than calendar days. Maize cell division halts below $10^\circ\text{C}$ ($T_{\text{base}}$) and development plateaus/suffers heat stress above $30^\circ\text{C}$ ($T_{\text{cap}}$).
   - $T'\max$ caps extreme temperatures at $30^\circ\text{C}$, and $T'\min$ raises sub-base temperatures to $10^\circ\text{C}$.

2. **Reference Evapotranspiration ($ET_0$) — Hargreaves–Samani (1985)**:
   $$ET_0 = 0.0023 \cdot R_a \cdot (T_{\text{mean}} + 17.8) \cdot \sqrt{T\max - T\min}$$
   - **Why this formula?** $ET_0$ represents the evaporative demand of the atmosphere over a standardized grass surface. In rural areas where solar radiation, relative humidity, and wind speed sensors are absent, Hargreaves–Samani accurately estimates $ET_0$ using only daily $T\max$, $T\min$, and extraterrestrial radiation $R_a$.
   - **Tiering**: When full ERA5 or local weather station data is present (including humidity, wind, and shortwave radiation), the engine automatically upgrades to the comprehensive **FAO-56 Penman–Monteith** equation.

3. **Soil Water Balance — FAO-56 Single-Bucket Root Zone Model**:
   $$D(t) = D(t-1) - P_{\text{eff}} - I(t) + ET_c$$
   $$\text{where } ET_c = K_c \cdot ET_0$$
   - $D(t)$: Root-zone soil water depletion on day $t$ (in mm).
   - $P_{\text{eff}}$: Effective precipitation (rainfall that infiltrates rather than running off).
   - $I(t)$: Irrigation applied.
   - $K_c$: Crop coefficient, scaling reference evapotranspiration across growth stages:
     - **Initial stage**: $K_c = 0.30$
     - **Vegetative/Development stage**: $K_c = 0.70$
     - **Mid-season (Flowering/Grain filling)**: $K_c = 1.20$
     - **Late-season (Maturity)**: $K_c = 0.60$

4. **Irrigation Trigger Threshold**:
   $$\text{Irrigate when } D(t) \ge \text{RAW} = \text{MAD} \cdot \text{TAW}$$
   - **TAW (Total Available Water)**: Total water depth that the root zone can hold between field capacity and permanent wilting point ($TAW = 1000 \cdot (\theta_{FC} - \theta_{WP}) \cdot Z_r$).
   - **MAD (Management Allowed Depletion)**: For maize, standard MAD is $0.55$. Once 55% of available water is depleted, transpiration decreases and crop stress begins.
   - **Dynamic tightening**: During critical flowering stages (VT–R1), MAD drops to $0.40$ (or $0.80 \times \text{RAW}$) to prevent pollination failure.

#### B. Phenology from Accumulated GDD (Top-Right)
* **Biological Stages**:
  - `VE (Emergence)`: $60^\circ\text{C}\cdot\text{d}$
  - `V4 (4-leaf collar)`: $300^\circ\text{C}\cdot\text{d}$
  - `V8 (8-leaf / Whorl)`: $550^\circ\text{C}\cdot\text{d}$
  - **`VT (Tasselling)`**: $900^\circ\text{C}\cdot\text{d}$ *(Highlighted in Red)*
  - **`R1 (Silking)`**: $1000^\circ\text{C}\cdot\text{d}$ *(Highlighted in Red)*
  - **`R3 (Milk stage)`**: $1250^\circ\text{C}\cdot\text{d}$ *(Highlighted in Red)*
  - **`R6 (Physiological Maturity)`**: $1500^\circ\text{C}\cdot\text{d}$ *(Highlighted in Red)*
* **Why VT and R1 are in Red**:
  - Silking and tasselling represent the critical reproductive window. Water stress during this 2-week period causes silk desiccation and pollen-silk asynchrony, resulting in up to **50–70% permanent kernel abortion**.

#### C. Parameter Resolution — "Policy as Data" (Bottom-Left)
* **Design Philosophy**: *"A district is not a threshold; it is a lookup key."*
  - **Rulepacks**: Hold pure conditional logic (e.g., `if depletion >= raw then IRRIGATE`) with no hardcoded local constants.
  - **Parameter files**: Hold empirical constants (ETL thresholds, fertilizer schedules) keyed strictly by agronomic attributes (soil texture, crop stage, irrigation type).
  - **Region files**: Map administrative units (e.g., Dharwad taluk) to biophysical realities (Agro-Climatic Zone 8 - Northern Transition Zone, medium black soil, nearby weather stations).
* **Cascade Fallback Order**:
  $$\text{Farm-level data} \longrightarrow \text{Attribute match} \longrightarrow \text{Agro-climatic Zone default} \longrightarrow \text{National default}$$
  - The system records which level in the cascade was used, enabling transparency: if the farmer did not supply a soil type, the advisory explicitly notes: *"Assumed medium black soil (Dharwad zone default). Please specify your soil type to refine."*

#### D. Worked Example — Fall Armyworm (FAW) (Bottom-Right)
* **Dynamic Economic Threshold Level (ETL)**:
  - **Early Whorl (V4–V8)**: ETL = **5% damaged plants** (seedlings have small leaf area; apical meristem damage kills the plant).
  - **Late Whorl (V8–VT)**: ETL = **10–20% damaged plants** (foliage is robust; plant can compensate for moderate leaf feeding).
* **Chemical Safety Enforcement**: No dose or chemical name is ever emitted unless it has an exact registered label reference from the Central Insecticide Board & Registration Committee (CIB&RC) whitelist.

---

### Slide 2: Natural Language Understanding (NLU)

#### A. Multi-Script Routing Pipeline
$$\text{Raw Input} \longrightarrow \text{Script Routing} \longrightarrow \text{Normalization} \longrightarrow \text{Transliteration} \longrightarrow \text{Extraction} \longrightarrow \text{IntentFrame}$$
* Rural farmers interact in diverse formats:
  1. **Kannada Script** (`ಈ ವಾರ ನೀರು ಹಾಯಿಸಬೇಕಾ?`): Routed directly to encoder.
  2. **English** (`should I irrigate this week`): Routed directly to encoder.
  3. **Romanized Kannada** (`bisi ide, neeru hakbeka?`): Classified via character n-grams and transliterated into Kannada script phonemes before extraction.
  4. **Code-Mixed** (`ನೀರು hakbeka?`): Merges Latin and Kannada token paths.

#### B. Architectural Highlights & Model Design
1. **Encoder Choice — Google MuRIL**:
   - Unlike generic mBERT or XLM-RoBERTa, **MuRIL** (*Multilingual Representations for Indian Languages*) was pre-trained on Indian languages paired with their transliterated counterparts (e.g., Kannada paired with Romanized Kannada).
2. **Size Reduction & Vocabulary Pruning**:
   - MuRIL's base vocabulary contains ~197,000 tokens across hundreds of global scripts. Embeddings account for over 65% of the model parameters.
   - We **pruned the vocabulary to ~40,000 tokens**, retaining only Kannada, Latin, numbers, punctuation, and agronomic terms.
   - Distilled from 12 layers down to 3–6 layers using intermediate hidden-state MSE loss and KL divergence, enabling ultra-fast inference on edge devices.
3. **Calibrated Refusal & Out-of-Domain (OOD) Protection**:
   - Employs a pre-computed kNN embedding bank (`knn_bank.bin`) and temperature-scaled Softmax.
   - If an input query is out-of-scope (e.g., cricket, politics, general chat), the confidence drops below the threshold ($\tau_1 = 0.82$, kNN floor $0.55$) and the system emits an explicit refusal rather than fabricating an answer.
4. **Intent & Slot Inventory**:
   - **15 Closed Intents**: covering the entire crop cycle (e.g., `irrigation_advice`, `sowing_window`, `variety_recommendation`, `fertilizer_dose`, `pest_management`).
   - **Gazetteer Override**: Closed-vocabulary entities (taluks, maize hybrid names, active ingredients) are matched against an exhaustive gazetteer dictionary. Gazetteer matches strictly override neural model token classifications.

---

### Slide 3: System Architecture & Data Engineering Pipeline

#### A. Four Distinct Boundary-Separated Layers
| Layer | Components | Data Object Crossing Boundary |
| :--- | :--- | :--- |
| **1. Input** | Kannada / English / Romanized text / Web Speech API audio | `utterance : string` |
| **2. Understanding** | Script router $\rightarrow$ transliteration $\rightarrow$ Groq LLM (cloud) or Distilled MuRIL / regex (offline) | `IntentFrame { intent, slots, confidence }` |
| **3. Reasoning** *(No Model Inference)* | Agro-features (GDD, $ET_0$, FAO-56 balance) $\rightarrow$ Phenology $\rightarrow$ ParameterResolver $\rightarrow$ RuleEngine | `Advisory { headline, facts, evidence, confidence }` |
| **4. Expression** | Bilingual templates $\rightarrow$ Grounding Guard $\rightarrow$ UI Advisory Card & Evidence Panel | `rendered text, guard-checked` |

#### B. Knowledge Compilation Pipeline
- Rather than parsing raw YAML files at runtime inside the browser/PWA, `scripts/build-kb.ts` validates all rulepacks and parameters against strict **Zod schemas** during build time.
- It outputs `knowledge_compiled.ts`—a static, typed in-memory object with **zero runtime filesystem dependencies**.

#### C. Grounding Guard (`packages/core/src/expression/guard.ts`)
Before any rendered text or LLM summary is shown to the farmer, it must pass two gates:
1. **Chemical Whitelist Guard**: Any chemical mentioned must strictly belong to the whitelisted active ingredients (e.g., *Emamectin Benzoate*, *Spinetoram*, *Chlorantraniliprole*).
2. **Numeric Grounding Guard**: Every digit/number in the conversational output is extracted via regex and verified to exist within the structured `Advisory` facts. Any hallucinated quantity or dose causes immediate output rejection.

---

### Slide 4: Dataset Analysis & Scenario Testing

#### A. Curated Datasets
1. **Open-Meteo ERA5 Reanalysis (1990–Present)**: Continuous daily records of $T\max$, $T\min$, precipitation, solar radiation, relative humidity, and wind speed for 6 coordinates across Dharwad district.
2. **IMD Ground Station Records**: Overlapping ground observations used to compute station-level bias corrections against the satellite reanalysis series.
3. **District Crop Statistics**: Historical acreage, production, and yield data by taluk for Kharif and Rabi maize.
4. **Authoritative Package of Practices (POP)**: UAS Dharwad and ICAR-IIMR manuals. Every single parameter in the codebase carries document name and page number citations.

#### B. Quality Control & Data Hygiene
- **The "Rainfall Zero vs Unknown" Law**: Missing rainfall data is **never linearly interpolated**. In agronomy, $0\text{ mm}$ (drought) and missing data (broken sensor) are polar opposites. Imputing zeros as averages or vice-versa ruins dry-spell detection and leads to catastrophic advisory failures.

#### C. The 4 Benchmark Scenario Tests
1. **Scenario 1: Nine rainless days across VT–R1**:
   - Tests that the system recognizes the critical flowering window, lowers the depletion tolerance ($0.8 \times \text{RAW}$), and triggers an immediate `IRRIGATE` advisory.
2. **Scenario 2: Delayed & erratic monsoon onset**:
   - Tests the sowing-window rule. Prevents farmers from sowing on misleading isolated showers; requires minimum $50\text{--}75\text{ mm}$ cumulative rain over 3 consecutive days with moist seedbed conditions.
3. **Scenario 3: Whorl-stage Fall Armyworm (V4–V8)**:
   - Tests dynamic ETL (5% threshold) and verifies that only CIB&RC-approved bio-agents or chemicals are recommended with PPE safety cautions.
4. **Scenario 4: Missing soil type resolution**:
   - Tests the parameter cascade when soil type is omitted. Successfully resolves using Dharwad agro-climatic zone default (medium black soil) and visibly discloses this assumption to the user.

---

## 3. Required PPT Corrections

Please make the following corrections to the presentation slides:

| Slide | Location | Issue Identified | Exact Correction |
| :--- | :--- | :--- | :--- |
| **Slide 2** *(NLU)* | Table: Row 1, Col 2 | **Kannada Font Glyph Corruption**: Shows `ೈ್ಯ ವಾರ ನೀರು ಹಾಯಿಸಬೇಕಾ?` with an orphaned vowel sign `ೈ್ಯ`. | Change text to: **`ಈ ವಾರ ನೀರು ಹಾಯಿಸಬೇಕಾ?`** *(Ee vaara neeru haayisabeka?)* |
| **Slide 1** *(Reasoning)* | Bottom-Left Box | **Visual formatting artifact**: Text box starting with *"The resolver cascades farm..."* has a visible grey dotted focus border. | In PowerPoint / Google Slides, select the text box and set **Shape Outline** to **"No Outline"**. |
| **Slide 1** *(Reasoning)* | Left: Water Balance | Missing irrigation term in equation: $D(t) = D(t-1) - P(\text{eff}) + Kc \cdot ET_0$. | Update equation to include irrigation: **$D(t) = D(t-1) - P_{\text{eff}} - I(t) + ET_c$** *(where $ET_c = K_c \cdot ET_0$)*. |
| **Slide 3** *(Architecture)* | Layer 2 | Mentions Groq and offline heuristic, while Slide 2 emphasizes MuRIL. | Add brief subtitle or note: **"Hybrid NLU: Cloud via Groq JSON mode; Edge/Offline via Distilled MuRIL ONNX + Heuristics."** |

---

## 4. Evaluator Q&A Cheat Sheet

### Q1: *"Why not simply connect ChatGPT or Gemini to WhatsApp using a prompt?"*
> **Answer**: Prompt engineering cannot mathematically guarantee adherence. LLMs have non-zero hallucination rates and cannot perform daily recursive physical water-balance arithmetic over 100+ days. In agriculture, an incorrect chemical dose burns crops or leaves toxic residues. Our architecture restricts the LLM to linguistic understanding (`IntentFrame`), while all calculations and recommendations are 100% deterministic and auditable.

### Q2: *"Why calculate crop stages with GDD instead of Days After Sowing (DAS)?"*
> **Answer**: Crop development is driven by thermal energy, not calendar days. In a hot Kharif season, maize reaches tasselling in 48 days; in a cloudy, cool season, it may take 65 days. If fertilizer or irrigation schedules are pinned to calendar days, they miss the critical physiological window. GDD tracking ensures interventions match the true biological stage of the crop.

### Q3: *"How does the system work without internet in remote villages?"*
> **Answer**: 
> 1. The knowledge base is pre-compiled at build time into an in-memory TypeScript bundle with zero database/filesystem calls.
> 2. The NLU employs a distilled, quantized INT8 MuRIL model running via ONNX runtime in the browser / mobile app, with local keyword heuristics as a fallback.
> 3. The app is distributed as an offline-capable Progressive Web App (PWA) and standalone Android APK (`Holamaatu.apk`).

### Q4: *"What is the Grounding Guard?"*
> **Answer**: It is our deterministic safety layer that validates any text generated for the farmer. It strictly enforces:
> 1. No chemical is mentioned unless it is in the registered CIB&RC whitelist.
> 2. Every single number in the output text must match an audited fact from the deterministic advisory payload.

---

## 5. Technical Glossary for Quick Reference

- **GDD (Growing Degree Days)**: Cumulative heat units above a crop's base temperature required to transition between phenological stages.
- **$ET_0$ (Reference Evapotranspiration)**: Evaporation from a well-watered standard grass surface under given atmospheric conditions.
- **TAW (Total Available Water)**: Total water depth stored in the root zone between Field Capacity and Permanent Wilting Point ($mm$).
- **RAW (Readily Available Water)**: Fraction of TAW that a crop can extract without suffering water stress ($\text{RAW} = \text{MAD} \times \text{TAW}$).
- **MAD (Management Allowed Depletion)**: Critical depletion fraction (0.55 for maize; 0.40 during silking).
- **ETL (Economic Threshold Level)**: Pest population density or damage percentage at which control measures must be taken to prevent reaching the Economic Injury Level.
- **CIB&RC**: Central Insecticide Board & Registration Committee (statutory regulatory authority for agricultural chemicals in India).
- **MuRIL**: Multilingual Representations for Indian Languages (Google Research pre-trained transformer).
