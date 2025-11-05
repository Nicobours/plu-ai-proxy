
// Minimal Express endpoint for /ai/extract
import express from "express";
import fetch from "node-fetch";
import * as cheerio from "cheerio"; // in case you point to HTML pages
import { readFile } from "fs/promises";

const app = express();
app.use(express.json({ limit: "2mb" }));

// TODO: implement your own robust PDF-to-text (e.g., pdf-parse, Tesseract for scanned PDFs, or a SaaS).
async function getTextFromUrl(url) {
  // Placeholder: in production, fetch & parse the PDF; here we just fetch raw and return a stub.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
  const buf = await res.arrayBuffer();
  // Replace with actual PDF text extraction. For demo, return first bytes length only.
  return `PDF content length: ${buf.byteLength}. (TODO: extract text here)`;
}

app.post("/ai/extract", async (req, res) => {
  try {
    const { zoneCode, zoneLabel, reglementTextUrl, documentName, documentType, documentDate } = req.body || {};

    if (!zoneCode || !reglementTextUrl) {
      return res.status(400).json({ error: "Missing zoneCode or reglementTextUrl" });
    }

    const text = await getTextFromUrl(reglementTextUrl);
    const prompt = {
      model: "mistral-large-latest",
      messages: [
        { role: "system", content: "Tu es un assistant d’urbanisme. Tu extrais uniquement les règles applicables et renvoies du JSON strictement valide." },
        { role: "user", content: `Contexte:
- Document: ${documentName||""} (type: ${documentType||""}, approuvé le: ${documentDate||""})
- Zone: ${zoneCode} — ${zoneLabel||""}
- Extrait de règlement (texte brut, potentiellement partiel): 
---
${text.slice(0, 20000)}
---

Tâche:
1) Extrait les règles APPLICABLES à la zone indiquée.
2) Retourne STRICTEMENT du JSON, sans texte additionnel.
3) Utilise ce schéma (toutes les clés doivent exister, null si inconnu):
{
  "zone": "string",
  "articles": {
    "hauteur_max": "string|null",
    "implantation": "string|null",
    "emprise_sol": "string|null",
    "prospects": "string|null",
    "densite": "string|null",
    "stationnement": "string|null",
    "materiaux": "string|null",
    "autres": ["string"]
  },
  "sources": [
    { "page": "number|null", "citation": "string|null" }
  ],
  "mise_en_garde": "string|null"
}

Lignes directrices:
- Si l’information n’est pas explicite dans l’extrait, laisse null et ajoute une entrée dans "mise_en_garde".
- Les valeurs chiffrées doivent conserver les unités (m, %, ulogt, etc.).
- Cite 1–3 extraits courts pertinents et indique la page si disponible.` }
      ],
      temperature: 0.2
    };

    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.MISTRAL_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(prompt)
    });
    const data = await r.json();

    // Try to parse JSON from model output
    let content = data?.choices?.[0]?.message?.content || "{}";
    // Remove potential code fences
    content = content.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    try {
      const parsed = JSON.parse(content);
      res.json(parsed);
    } catch (e) {
      res.json({ raw: content });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: String(err) });
  }
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => console.log(`AI proxy listening on :${PORT}`));
