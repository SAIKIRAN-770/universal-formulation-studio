function inferBCS(xlogp, mw) {
  const logP = Number(xlogp);
  const weight = Number(mw);
  if (Number.isNaN(logP) || Number.isNaN(weight)) return "Pending descriptor check";
  if (logP < 1.7 && weight < 500) return "BCS Class I / III candidate (verify solubility)";
  if (logP >= 1.7) return "BCS Class II / IV candidate (low aqueous solubility risk)";
  return "Review experimental solubility & permeability";
}

function compatibilityNotes(smiles = "", xlogp = null) {
  const notes = [];
  if (smiles.includes("C(=O)O") || smiles.includes("C(=O)[O-]")) {
    notes.push("Carboxylic acid group: monitor alkaline excipient interactions & moisture uptake.");
  }
  if (smiles.includes("N")) {
    notes.push("Amine/nitrogen site: screen for Maillard browning with reducing sugars.");
  }
  if (xlogp !== null && Number(xlogp) > 3) {
    notes.push("Lipophilic API: limit hydrophobic lubricant levels and verify wetting/surfactant need.");
  }
  if (!notes.length) notes.push("No structural alert flagged; run binary excipient compatibility DSC/HPLC.");
  return notes;
}

export async function queryStandardSources(apiName) {
  const q = encodeURIComponent(apiName.trim());
  const out = {
    query: apiName.trim(),
    fetchedAt: new Date().toISOString(),
    sources: {
      pubchem: { status: "pending", note: "Chemical & physicochemical reference" },
      dailymed: { status: "pending", note: "NIH SPL label & dosage forms" },
      openfda: { status: "pending", note: "US FDA NDC/product records" },
      cdsco_ema: { status: "ingest_required", note: "CDSCO / EMA snapshot sync required for live feed" }
    },
    molecule: null,
    bcsHint: "Pending",
    compatibility: [],
    labels: [],
    fdaProducts: [],
    feasibleForms: ["Tablet", "Capsule", "Solution", "Suspension", "Cream"]
  };

  try {
    const cidRes = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${q}/cids/JSON`);
    if (cidRes.ok) {
      const cid = (await cidRes.json())?.IdentifierList?.CID?.[0];
      if (cid) {
        const pRes = await fetch(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/` +
          `Title,MolecularFormula,MolecularWeight,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount,CanonicalSMILES,InChIKey/JSON`
        );
        const props = pRes.ok ? ((await pRes.json())?.PropertyTable?.Properties?.[0] || {}) : {};
        const smiles = props.CanonicalSMILES || props.ConnectivitySMILES || "";
        out.molecule = {
          cid,
          title: props.Title || apiName.trim(),
          formula: props.MolecularFormula || "N/A",
          mw: props.MolecularWeight ?? "N/A",
          xlogp: props.XLogP ?? "N/A",
          tpsa: props.TPSA ?? "N/A",
          hbd: props.HBondDonorCount ?? "N/A",
          hba: props.HBondAcceptorCount ?? "N/A",
          smiles: smiles || "N/A",
          inchikey: props.InChIKey || "N/A",
          img: `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/record/PNG?image_size=240x240`
        };
        out.bcsHint = inferBCS(props.XLogP, props.MolecularWeight);
        out.compatibility = compatibilityNotes(smiles, props.XLogP);
        out.sources.pubchem.status = "live";
      } else {
        out.sources.pubchem.status = "not_found";
      }
    } else {
      out.sources.pubchem.status = "not_found";
    }
  } catch {
    out.sources.pubchem.status = "error";
  }

  try {
    const dmUrl = `https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${q}&page_size=5`;
    let dmRes = await fetch(dmUrl);
    if (!dmRes.ok) {
      dmRes = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(dmUrl)}`);
    }
    if (dmRes.ok) {
      const rows = (await dmRes.json())?.data || [];
      out.labels = rows.map((r) => ({
        title: r.title,
        setid: r.setid,
        url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${r.setid}`
      }));
      out.sources.dailymed.status = rows.length ? "live via fallback/direct" : "no_match";
    } else {
      out.sources.dailymed.status = "cors_blocked";
    }
  } catch {
    out.sources.dailymed.status = "cors_blocked";
  }

  try {
    const fdaRes = await fetch(`https://api.fda.gov/drug/ndc.json?search=generic_name:"${q}"&limit=5`);
    if (fdaRes.ok) {
      const rows = (await fdaRes.json())?.results || [];
      out.fdaProducts = rows.map((r) => ({
        brand: r.brand_name || "N/A",
        form: r.dosage_form || "N/A",
        route: (r.route || []).join(", ") || "N/A"
      }));
      const mapped = new Set(["Tablet", "Capsule", "Solution", "Suspension", "Cream"]);
      rows.forEach((r) => {
        const low = String(r.dosage_form || "").toLowerCase();
        if (low.includes("tablet")) mapped.add("Tablet");
        if (low.includes("capsule")) mapped.add("Capsule");
        if (low.includes("solution")) mapped.add("Solution");
        if (low.includes("suspension")) mapped.add("Suspension");
        if (low.includes("cream") || low.includes("ointment")) mapped.add("Cream");
      });
      out.feasibleForms = [...mapped];
      out.sources.openfda.status = rows.length ? "live" : "no_match";
    } else {
      out.sources.openfda.status = "no_match";
    }
  } catch {
    out.sources.openfda.status = "error";
  }

  return out;
}
