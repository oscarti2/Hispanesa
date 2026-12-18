import { CarfaxData } from "../types";
import { auth } from "../lib/firebase";

async function getAuthHeaders() {
  const user = auth.currentUser;
  if (!user) return { "Content-Type": "application/json" };
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${token}`
  };
}

export async function fetchCarfaxReport(identifier: { vin?: string; plate?: string; appraisalId?: string }): Promise<CarfaxData> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/carfax/fetch-report", {
      method: "POST",
      headers,
      body: JSON.stringify(identifier),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || "Error al consultar la API de CARFAX");
    }

    const data = await response.json();
    return data;
  } catch (error: any) {
    console.error("Error fetching CARFAX report:", error);
    throw error;
  }
}

export async function checkCarfaxTokenStatus(): Promise<{ active: boolean; message?: string; expiresAt?: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/carfax/token-status", {
      method: "GET",
      headers
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      return { active: false, message: err.error || "No se pudo verificar el token de CARFAX" };
    }
    return await response.json();
  } catch (error: any) {
    console.error("Error checking CARFAX token status:", error);
    return { active: false, message: error.message };
  }
}
