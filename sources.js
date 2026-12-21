export async function queryStandardSources(apiName) {
  const q = encodeURIComponent(apiName.trim());
  const out = {
    query: apiName.trim(),
    fetchedAt: new Date().toISOString(),
    sources: {
      pubchem: { status: "pending", note: "Chemical & physicochemical reference" },
      dailymed: { status: "pending", note: "NIH SPL label & dosage forms" },
      openfda: { status: "pending", note: "US FDA NDC/product records" },
      cdsco_ema: { status: "ingest_required", note: "CDSCO / EMA require backend sync proxy for live CORS-free feed" }
    },
    molecule: null,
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
        out.molecule = {
          cid,
          title: props.Title || apiName.trim(),
          formula: props.MolecularFormula || "N/A",
          mw: props.MolecularWeight ?? "N/A",
          xlogp: props.XLogP ?? "N/A",
          tpsa: props.TPSA ?? "N/A",
          hbd: props.HBondDonorCount ?? "N/A",
          hba: props.HBondAcceptorCount ?? "N/A",
          smiles: props.CanonicalSMILES || "N/A",
          inchikey: props.InChIKey || "N/A",
          img: `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/record/PNG?image_size=240x240`
        };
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
    const dmRes = await fetch(`https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${q}&page_size=5`);
    if (dmRes.ok) {
      const rows = (await dmRes.json())?.data || [];
      out.labels = rows.map((r) => ({
        title: r.title,
        setid: r.setid,
        url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${r.setid}`
      }));
      out.sources.dailymed.status = rows.length ? "live" : "no_match";
    } else {
      out.sources.dailymed.status = "error";
    }
  } catch {
    out.sources.dailymed.status = "error";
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
      const detected = [...new Set(rows.map((r) => r.dosage_form).filter(Boolean))];
      if (detected.length) {
        const mapped = new Set(["Tablet", "Capsule", "Solution", "Suspension", "Cream"]);
        detected.forEach((d) => {
          const low = d.toLowerCase();
          if (low.includes("tablet")) mapped.add("Tablet");
          if (low.includes("capsule")) mapped.add("Capsule");
          if (low.includes("solution")) mapped.add("Solution");
          if (low.includes("suspension")) mapped.add("Suspension");
          if (low.includes("cream") || low.includes("ointment")) mapped.add("Cream");
        });
        out.feasibleForms = [...mapped];
      }
      out.sources.openfda.status = rows.length ? "live" : "no_match";
    } else {
      out.sources.openfda.status = "no_match";
    }
  } catch {
    out.sources.openfda.status = "error";
  }

  return out;
}
