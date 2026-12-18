import { PhotoEntry } from "../types";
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

export async function extractDocumentData(base64Image: string): Promise<{ plate: string; vin: string; regDate: string; brand?: string; clientName?: string; katashiko?: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/extract-doc", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image }),
    });
    
    if (!response.ok) throw new Error("Failed to extract document data");
    return await response.json();
  } catch (error) {
    console.error("Error extracting document data:", error);
    return { plate: '', vin: '', regDate: '', brand: '', clientName: '', katashiko: '' };
  }
}

export async function extractToshikoData(base64Image: string): Promise<{
  version?: string;
  plate?: string;
  brand?: string;
  model?: string;
  regDate?: string;
  fuel?: string;
  katashiko?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/extract-toshiko", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image }),
    });
    
    if (!response.ok) throw new Error("Failed to extract Toshiko data");
    return await response.json();
  } catch (error) {
    console.error("Error extracting Toshiko data:", error);
    return {};
  }
}

export async function extractMileage(base64Image: string): Promise<{ km: number | null }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/extract-mileage", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image }),
    });
    
    if (!response.ok) throw new Error("Failed to extract mileage");
    const data = await response.json();
    return { km: data.km === -1 ? null : data.km };
  } catch (error) {
    console.error("Error extracting mileage data:", error);
    return { km: null };
  }
}

export async function validateVehiclePhoto(base64Image: string, label: string): Promise<{ isValid: boolean; reason?: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/validate-photo", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image, label }),
    });

    if (!response.ok) throw new Error("Failed to validate photo");
    return await response.json();
  } catch (error) {
    console.error("Error validating photo:", error);
    return { isValid: false, reason: "Error de conexión con IA" };
  }
}

export async function analyzeImageForDamages(base64Image: string, mimeType: string): Promise<{
  damages: string[];
  mechanical: string[];
  bodywork: string[];
  observations: string;
}> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/analyze-damages", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image, mimeType }),
    });

    if (!response.ok) throw new Error("Failed to analyze damages");
    const data = await response.json();
    return {
      damages: Array.isArray(data?.damages) ? data.damages : [],
      mechanical: Array.isArray(data?.mechanical) ? data.mechanical : [],
      bodywork: Array.isArray(data?.bodywork) ? data.bodywork : [],
      observations: data?.observations || ""
    };
  } catch (error) {
    console.error("Error analyzing image with Gemini:", error);
    return { damages: [], mechanical: [], bodywork: [], observations: "" };
  }
}

export async function compareVehiclePhotos(originalPhotos: PhotoEntry[], newPhotos: PhotoEntry[]): Promise<{ summary: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/compare-photos", {
      method: "POST",
      headers,
      body: JSON.stringify({ originalPhotos, newPhotos }),
    });

    if (!response.ok) throw new Error("Failed to compare photos");
    return await response.json();
  } catch (error) {
    console.error("Error comparing photos:", error);
    return { summary: "Error al comparar las imágenes con la IA." };
  }
}

export async function maquetarPhotoConIA(
  base64Image: string,
  backgroundBase64?: string,
  promptText?: string,
  backgroundType?: string,
  photoLabel?: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/maquetar-foto", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image, backgroundBase64, promptText, backgroundType, photoLabel }),
    });

    if (!response.ok) {
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        const errData = await response.json();
        throw new Error(errData.error || "Failed to edit image with AI");
      } else {
        const textError = await response.text();
        console.error("Server returned non-JSON error:", textError.substring(0, 200));
        throw new Error(`Error del servidor (código ${response.status}). Es posible que la cuota de la API se haya agotado o haya un problema de red.`);
      }
    }
    return await response.json();
  } catch (error: any) {
    console.error("Error editing photo with IA:", error);
    return { success: false, error: error.message || "Error al conectar con el servidor" };
  }
}

export async function classifyPhotos(images: string[], labels: string[]): Promise<Record<number, string>> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/classify-photos", {
      method: "POST",
      headers,
      body: JSON.stringify({ images, labels }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Classify photos failed with status ${response.status}:`, errorText);
      throw new Error(`Failed to classify photos: ${response.status}`);
    }
    
    return await response.json();
  } catch (error) {
    console.error("Error classifying photos:", error);
    return {};
  }
}

export interface MarketValuationRecommendation {
  retailMin: number;
  retailMax: number;
  marketAverage: number;
  recommendedOffer: number;
  reasoning: string;
  sources: Array<{
    title: string;
    uri: string;
    price?: string;
  }>;
}

export async function getMarketValuation(params: {
  brand_model: string;
  trim_level?: string;
  reg_date?: string;
  km?: number;
  fuel?: string;
  checklist?: any;
}): Promise<MarketValuationRecommendation | null> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/market-valuation", {
      method: "POST",
      headers,
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Market valuation failed with status ${response.status}:`, errorText);
      throw new Error(`Failed to get market valuation: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Error getting market valuation:", error);
    return null;
  }
}

export async function uploadPhotoToGCS(base64Image: string, fileName?: string): Promise<{ success: boolean; url: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/upload-photo", {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image, fileName }),
    });

    if (!response.ok) throw new Error("Failed to upload photo to GCS");
    return await response.json();
  } catch (error) {
    console.error("Error uploading photo to GCS:", error);
    return { success: false, url: "" };
  }
}

export async function deletePhotoFromGCS(url: string, appraisalId?: string): Promise<{ success: boolean }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch("/api/gemini/delete-photo", {
      method: "POST",
      headers,
      body: JSON.stringify({ url, appraisalId }),
    });

    if (!response.ok) throw new Error("Failed to delete photo from GCS");
    return await response.json();
  } catch (error) {
    console.error("Error deleting photo from GCS:", error);
    return { success: false };
  }
}

