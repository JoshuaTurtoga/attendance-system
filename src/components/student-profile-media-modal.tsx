"use client";

import React, { useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { updateProfileMedia } from "@/lib/data/profiles";
import { X, Upload, Camera, User, CreditCard, CheckCircle2, Loader2 } from "lucide-react";
import { isNativePlatform, pickNativeImage } from "@/lib/mobile/capacitor";

interface StudentProfileMediaModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAvatarUrl?: string;
  initialUbIdUrl?: string;
  onSaved: (updates: { avatarUrl?: string; ubIdUrl?: string }) => void;
}

async function compressDataUrl(rawDataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(rawDataUrl);
    img.onload = () => {
      const MAX_DIM = 900;
      let width = img.width;
      let height = img.height;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width > height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.src = rawDataUrl;
  });
}

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, JPEG, WebP).");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Image size should not exceed 10MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = (e) => {
      void compressDataUrl(e.target?.result as string).then(resolve);
    };
    reader.readAsDataURL(file);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function StudentProfileMediaModal({
  isOpen,
  onClose,
  initialAvatarUrl,
  initialUbIdUrl,
  onSaved,
}: StudentProfileMediaModalProps) {
  const { currentUser } = useAuth();

  if (!isOpen || !currentUser) return null;

  return (
    <StudentProfileMediaModalInner
      key={`${currentUser.id}-${initialAvatarUrl || ""}-${initialUbIdUrl || ""}`}
      onClose={onClose}
      initialAvatarUrl={initialAvatarUrl}
      initialUbIdUrl={initialUbIdUrl}
      onSaved={onSaved}
    />
  );
}

function StudentProfileMediaModalInner({
  onClose,
  initialAvatarUrl,
  initialUbIdUrl,
  onSaved,
}: Omit<StudentProfileMediaModalProps, "isOpen">) {
  const { supabase, currentUser } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string>(initialAvatarUrl || "");
  const [ubIdUrl, setUbIdUrl] = useState<string>(initialUbIdUrl || "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingUbId, setUploadingUbId] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!currentUser) return null;

  const uploadToBucket = async (bucket: string, path: string, dataUrl: string): Promise<string> => {
    if (!supabase) return dataUrl;
    try {
      const blob = await dataUrlToBlob(dataUrl);
      const { error } = await supabase.storage
        .from(bucket)
        .upload(path, blob, { upsert: true, contentType: "image/jpeg" });
      if (error) return dataUrl;
      if (bucket === "profile-avatars") {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        return data?.publicUrl || dataUrl;
      }
      const { data } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, 60 * 60 * 24 * 365);
      return data?.signedUrl || dataUrl;
    } catch {
      return dataUrl;
    }
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const finalUrl = await uploadToBucket(
        "profile-avatars",
        `${currentUser.id}/avatar.jpg`,
        dataUrl
      );
      setAvatarUrl(finalUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload profile picture.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleUbIdFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingUbId(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const finalUrl = await uploadToBucket(
        "student-ids",
        `${currentUser.id}/ub-id.jpg`,
        dataUrl
      );
      setUbIdUrl(finalUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload UB ID picture.");
    } finally {
      setUploadingUbId(false);
    }
  };

  const handleNativeAvatarPick = async () => {
    setErrorMsg(null);
    setUploadingAvatar(true);
    try {
      const picked = await pickNativeImage("Profile Picture");
      if (!picked) return;
      const dataUrl = await compressDataUrl(picked.dataUrl);
      const finalUrl = await uploadToBucket(
        "profile-avatars",
        `${currentUser.id}/avatar.jpg`,
        dataUrl
      );
      setAvatarUrl(finalUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to capture profile picture.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleNativeUbIdPick = async () => {
    setErrorMsg(null);
    setUploadingUbId(true);
    try {
      const picked = await pickNativeImage("UB ID Picture");
      if (!picked) return;
      const dataUrl = await compressDataUrl(picked.dataUrl);
      const finalUrl = await uploadToBucket(
        "student-ids",
        `${currentUser.id}/ub-id.jpg`,
        dataUrl
      );
      setUbIdUrl(finalUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to capture UB ID picture.");
    } finally {
      setUploadingUbId(false);
    }
  };

  const handleSave = async () => {
    if (!supabase || isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await updateProfileMedia(supabase, currentUser.id, {
        avatarUrl: avatarUrl || null,
        ubIdUrl: ubIdUrl || null,
      });
      onSaved({
        avatarUrl: avatarUrl || undefined,
        ubIdUrl: ubIdUrl || undefined,
      });
      setSavedNotice(true);
      setTimeout(() => {
        setSavedNotice(false);
        onClose();
      }, 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save profile pictures.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-zinc-950">Koalify Profile &amp; UB ID</h3>
            <p className="text-xs text-zinc-500">
              Instructors can view your Profile Picture and UB ID in Koalify Accounts and linked Class Rosters.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {savedNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Profile &amp; UB ID saved!</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Profile Picture */}
          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-3 flex flex-col items-center text-center">
            <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#7C1D26]" />
              Profile Picture
            </span>
            <div className="w-24 h-24 rounded-full bg-white border border-zinc-200 overflow-hidden flex items-center justify-center shadow-xs">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <User className="w-8 h-8 text-zinc-300" />
              )}
            </div>
            {isNativePlatform() ? (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => void handleNativeAvatarPick()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-[#7C1D26]" />
                )}
                <span>{uploadingAvatar ? "Uploading..." : "Camera / Gallery"}</span>
              </button>
            ) : (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 cursor-pointer">
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#7C1D26]" />
                )}
                <span>{uploadingAvatar ? "Uploading..." : "Upload Photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarFile}
                  disabled={uploadingAvatar}
                />
              </label>
            )}
          </div>

          {/* UB ID Picture */}
          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-3 flex flex-col items-center text-center">
            <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#7C1D26]" />
              UB ID Picture
            </span>
            <div className="w-full h-24 rounded-xl bg-white border border-zinc-200 overflow-hidden flex items-center justify-center shadow-xs">
              {ubIdUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ubIdUrl} alt="UB ID" className="w-full h-full object-contain" />
              ) : (
                <CreditCard className="w-8 h-8 text-zinc-300" />
              )}
            </div>
            {isNativePlatform() ? (
              <button
                type="button"
                disabled={uploadingUbId}
                onClick={() => void handleNativeUbIdPick()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
              >
                {uploadingUbId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-[#7C1D26]" />
                )}
                <span>{uploadingUbId ? "Uploading..." : "Camera / Gallery"}</span>
              </button>
            ) : (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 cursor-pointer">
                {uploadingUbId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#7C1D26]" />
                )}
                <span>{uploadingUbId ? "Uploading..." : "Upload UB ID"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUbIdFile}
                  disabled={uploadingUbId}
                />
              </label>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving || uploadingAvatar || uploadingUbId}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {isSaving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </div>
    </div>
  );
}
