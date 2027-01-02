function docUrl(projectId, path) {
  const encoded = String(path).split("/").map(encodeURIComponent).join("/");
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${encoded}`;
}

export function fromFirestoreValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("mapValue" in value) {
    const out = {};
    for (const [k, v] of Object.entries(value.mapValue.fields || {})) out[k] = fromFirestoreValue(v);
    return out;
  }
  return null;
}

export function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) fields[key] = { nullValue: null };
    else if (typeof value === "boolean") fields[key] = { booleanValue: value };
    else if (typeof value === "number") fields[key] = Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    else if (key.toLowerCase().includes("expiry") || key.endsWith("At")) fields[key] = { timestampValue: value };
    else fields[key] = { stringValue: String(value) };
  }
  return fields;
}

export function decodeDoc(doc) {
  if (!doc || !doc.fields) return null;
  const out = { id: (doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields)) out[k] = fromFirestoreValue(v);
  return out;
}

export async function getDoc(projectId, token, path) {
  const res = await fetch(docUrl(projectId, path), {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status === 404) return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Firestore get failed");
  return decodeDoc(data);
}

export async function patchDoc(projectId, token, path, fields) {
  const mask = Object.keys(fields).map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`).join("&");
  const res = await fetch(`${docUrl(projectId, path)}?${mask}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ fields: toFirestoreFields(fields) })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Firestore write failed");
  return decodeDoc(data);
}

async function queryUserByEmail(projectId, token, email) {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "users" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "email" },
            op: "EQUAL",
            value: { stringValue: email }
          }
        },
        limit: 1
      }
    })
  });
  const rows = await res.json();
  if (!res.ok) throw new Error(rows.error?.message || "Firestore query failed");
  const hit = (Array.isArray(rows) ? rows : []).find((row) => row.document);
  return hit ? decodeDoc(hit.document) : null;
}

export async function findUserByEmail(projectId, token, email, emailRaw) {
  const lower = String(email || "").trim().toLowerCase();
  const raw = String(emailRaw || "").trim();
  const first = await queryUserByEmail(projectId, token, lower);
  if (first) return first;
  if (raw && raw !== lower) return queryUserByEmail(projectId, token, raw);
  return null;
}

export async function lookupAuthUid(projectId, token, email) {
  const user = await lookupAuthAccount(projectId, token, { email: [email] });
  return user?.localId || null;
}

export async function lookupAuthAccount(projectId, token, query) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(query)
  });
  const data = await res.json();
  if (!res.ok) return null;
  return data.users?.[0] || null;
}

export async function lookupAuthCreatedAt(projectId, token, uid) {
  const user = await lookupAuthAccount(projectId, token, { localId: [uid] });
  return user?.createdAt || null;
}
