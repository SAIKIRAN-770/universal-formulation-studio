export const EXCCIPIENT_LIBRARY = {
  Tablet: [
    { name: "Microcrystalline Cellulose (PH-102)", role: "Diluent / Binder", defaultPct: 45 },
    { name: "Croscarmellose Sodium", role: "Superdisintegrant", defaultPct: 4 },
    { name: "Povidone K30", role: "Binder", defaultPct: 3 },
    { name: "Magnesium Stearate", role: "Lubricant", defaultPct: 1 },
    { name: "Colloidal Silicon Dioxide", role: "Glidant", defaultPct: 1 }
  ],
  Capsule: [
    { name: "Pregelatinized Starch", role: "Diluent", defaultPct: 55 },
    { name: "Sodium Lauryl Sulfate", role: "Wetting Agent", defaultPct: 1.5 },
    { name: "Talc", role: "Glidant", defaultPct: 2 }
  ],
  Solution: [
    { name: "Purified Water / Co-solvent", role: "Vehicle", defaultPct: 70 },
    { name: "Glycerin / Propylene Glycol", role: "Solubilizer", defaultPct: 15 },
    { name: "Citric Acid / Buffer System", role: "pH Modifier", defaultPct: 2 },
    { name: "Methylparaben", role: "Preservative", defaultPct: 0.2 }
  ],
  Suspension: [
    { name: "Xanthan Gum", role: "Suspending Agent", defaultPct: 0.8 },
    { name: "Sorbitol Solution 70%", role: "Structurant / Sweetener", defaultPct: 25 },
    { name: "Polysorbate 80", role: "Wetting Agent", defaultPct: 0.5 },
    { name: "Sodium Benzoate", role: "Preservative", defaultPct: 0.2 }
  ],
  Cream: [
    { name: "Cetostearyl Alcohol", role: "Emulsifying Wax / Stiffener", defaultPct: 10 },
    { name: "Liquid Paraffin", role: "Oil Phase", defaultPct: 14 },
    { name: "Polysorbate 60", role: "Surfactant", defaultPct: 4 },
    { name: "Phenoxyethanol", role: "Preservative", defaultPct: 0.8 }
  ]
};

export const PROCESS_CHECKLIST = {
  Tablet: [
    "Dispense & sift API + diluents/disintegrants (#40 mesh); verify LOD.",
    "Dry-blend / granulate to target granule flow; add glidant and final lubricant.",
    "Compress at target force (monitor weight variation, hardness, friability).",
    "Perform IP/USP disintegration & dissolution Q-point verification."
  ],
  Capsule: [
    "Blend API, diluent, and wetting agent; check blend uniformity (RSD < 5%).",
    "Add lubricant/glidant briefly; fill into calibrated hard gelatin shells.",
    "Verify fill-weight CV, disintegration, and dissolution profile."
  ],
  Solution: [
    "Dissolve API in co-solvent/vehicle under controlled temperature & agitation.",
    "Adjust pH with buffer system; bring to final volume and polish-filter (0.22-0.45 um).",
    "Check clarity, assay, pH, viscosity, and microbial limits."
  ],
  Suspension: [
    "Disperse suspending agent and hydrate fully; wet API with surfactant.",
    "Homogenize to target particle size distribution; adjust pH & preservative.",
    "Verify sedimentation volume (F), redispersibility, and assay."
  ],
  Cream: [
    "Heat oil phase and aqueous phase separately to 70-75 C; incorporate API as specified.",
    "Emulsify under controlled shear; cool with gentle mixing to prevent aeration.",
    "Test spreadability, viscosity, phase separation, and assay."
  ]
};

export function autoFormula(form, apiDoseMg, totalBatchMg = 500) {
  const baseEx = (EXCCIPIENT_LIBRARY[form] || EXCCIPIENT_LIBRARY.Tablet).map((x) => ({ ...x }));
  const apiPct = Math.min(80, Math.max(1, (apiDoseMg / Math.max(totalBatchMg, apiDoseMg + 50)) * 100));
  const remaining = Math.max(5, 100 - apiPct);
  const sumDefault = baseEx.reduce((a, b) => a + b.defaultPct, 0) || 1;
  const rows = baseEx.map((x) => ({
    ...x,
    pct: Number(((x.defaultPct / sumDefault) * remaining).toFixed(2))
  }));
  return { apiPct: Number(apiPct.toFixed(2)), excipients: rows };
}

export function predictCQAs(form, apiPct, excipients, compressionKn = 10, mixingRpm = 250) {
  const exSum = excipients.reduce((a, b) => a + Number(b.pct || 0), 0);
  const totalPct = Number((apiPct + exSum).toFixed(2));
  const loadFactor = apiPct / 100;

  if (form === "Tablet") {
    const hardness = Number((4 + compressionKn * 0.72 - loadFactor * 2.1).toFixed(2));
    const friability = Number(Math.max(0.05, 1.35 - compressionKn * 0.08 + loadFactor * 0.55).toFixed(2));
    const dtMin = Number(Math.max(1.5, 4 + compressionKn * 0.65 + loadFactor * 8).toFixed(1));
    const q30 = Number(Math.min(99, Math.max(40, 96 - dtMin * 1.4 - loadFactor * 8)).toFixed(1));
    return {
      totalPct,
      metrics: [
        { label: "Hardness", value: `${hardness} kp`, pass: hardness >= 5 && hardness <= 14, spec: "5-14 kp" },
        { label: "Friability", value: `${friability} %`, pass: friability <= 1.0, spec: "<= 1.0%" },
        { label: "Disintegration", value: `${dtMin} min`, pass: dtMin <= 15, spec: "<= 15 min (IR)" },
        { label: "Dissolution (Q30)", value: `${q30} %`, pass: q30 >= 75, spec: ">= 75% target" }
      ]
    };
  }
  if (form === "Capsule") {
    const dtMin = Number(Math.max(2, 6 + loadFactor * 7).toFixed(1));
    const q45 = Number(Math.min(99, Math.max(45, 95 - loadFactor * 10)).toFixed(1));
    const cv = Number(Math.max(0.6, 2.2 - mixingRpm * 0.002 + loadFactor * 1.4).toFixed(2));
    return {
      totalPct,
      metrics: [
        { label: "Fill Weight CV", value: `${cv} %`, pass: cv <= 3.0, spec: "<= 3.0%" },
        { label: "Disintegration", value: `${dtMin} min`, pass: dtMin <= 20, spec: "<= 20 min" },
        { label: "Dissolution (Q45)", value: `${q45} %`, pass: q45 >= 75, spec: ">= 75%" }
      ]
    };
  }
  if (form === "Solution") {
    const viscosity = Number((1.2 + loadFactor * 2.5).toFixed(2));
    const clarity = loadFactor < 0.35 ? "Clear" : "Check Solubility";
    return {
      totalPct,
      metrics: [
        { label: "Clarity / Assay", value: clarity, pass: clarity === "Clear", spec: "Clear, no ppt" },
        { label: "Viscosity", value: `${viscosity} cP`, pass: viscosity <= 10, spec: "<= 10 cP" }
      ]
    };
  }
  if (form === "Suspension") {
    const sedVol = Number(Math.min(1.0, Math.max(0.45, 0.92 - loadFactor * 0.25 + mixingRpm * 0.0001)).toFixed(2));
    const redispersible = sedVol >= 0.75;
    return {
      totalPct,
      metrics: [
        { label: "Sedimentation Vol (F)", value: `${sedVol}`, pass: sedVol >= 0.75, spec: ">= 0.75" },
        { label: "Redispersibility", value: redispersible ? "Easy" : "Caking Risk", pass: redispersible, spec: "Easy" }
      ]
    };
  }
  const spread = Number(Math.max(2.5, 7.2 - loadFactor * 2.2 - mixingRpm * 0.002).toFixed(1));
  return {
    totalPct,
    metrics: [
      { label: "Spreadability", value: `${spread} cm`, pass: spread >= 4.0, spec: ">= 4.0 cm" },
      { label: "Phase Stability", value: apiPct <= 15 ? "Stable" : "Review", pass: apiPct <= 15, spec: "No syneresis" }
    ]
  };
}
