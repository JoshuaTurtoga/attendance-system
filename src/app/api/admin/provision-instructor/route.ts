import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";
import { mapProfileRow, type ProfileRow } from "@/lib/data/profiles";
import type { UserProfile } from "@/types";

interface ProvisionBody {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  email?: string;
  department?: string;
  password?: string;
}

const ALLOWED_ORIGINS = new Set(
  [
    "https://localhost",
    "http://localhost",
    "http://localhost:3000",
    "capacitor://localhost",
    "https://koalify.joshuaturtoga.dev",
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, ""),
  ].filter(Boolean)
);

function buildCorsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    return {};
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

function jsonResponse(
  request: Request,
  body: unknown,
  init?: { status?: number }
): NextResponse {
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: buildCorsHeaders(request),
  });
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}

/**
 * Admin-exclusive faculty provisioning. Instructors cannot self-register, so
 * only a verified administrator may create their account. Uses the service-role
 * key on the server after confirming the caller's admin role.
 *
 * Supports both cookie-based web sessions and `Authorization: Bearer <token>`
 * requests from the Capacitor Android app.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return jsonResponse(
      request,
      { error: "Supabase is not configured for this deployment." },
      { status: 503 }
    );
  }

  // Resolve caller either via Bearer token (mobile app) or SSR cookies (web)
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let callerUserId: string | null = null;
  let callerRoles: string[] = [];

  if (bearerToken) {
    const tokenClient = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${bearerToken}` } },
    });
    const {
      data: { user },
    } = await tokenClient.auth.getUser(bearerToken);
    if (!user) {
      return jsonResponse(request, { error: "Not authenticated." }, { status: 401 });
    }
    callerUserId = user.id;
    const { data: caller } = await tokenClient
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();
    callerRoles = (caller as { roles?: string[] } | null)?.roles ?? [];
  } else {
    const supabase = await createClient();
    if (!supabase) {
      return jsonResponse(
        request,
        { error: "Supabase is not configured for this deployment." },
        { status: 503 }
      );
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return jsonResponse(request, { error: "Not authenticated." }, { status: 401 });
    }
    callerUserId = user.id;
    const { data: caller } = await supabase
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();
    callerRoles = (caller as { roles?: string[] } | null)?.roles ?? [];
  }

  if (!callerUserId || !callerRoles.includes("admin")) {
    return jsonResponse(
      request,
      { error: "Only administrators may provision faculty accounts." },
      { status: 403 }
    );
  }

  let body: ProvisionBody;
  try {
    body = (await request.json()) as ProvisionBody;
  } catch {
    return jsonResponse(request, { error: "Invalid request body." }, { status: 400 });
  }

  const firstName = body.firstName?.trim() ?? "";
  const lastName = body.lastName?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const department = body.department?.trim() ?? "";
  const password = body.password ?? "";

  if (!firstName || !lastName || !email || !department || !password) {
    return jsonResponse(
      request,
      { error: "Name, email, department and a temporary password are required." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return jsonResponse(
      request,
      { error: "Server provisioning key is not configured." },
      { status: 503 }
    );
  }

  let targetUserId: string | null = null;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      role: "instructor",
      first_name: firstName,
      middle_name: body.middleName?.trim() ?? "",
      last_name: lastName,
      department,
      must_reset_password: true,
    },
  });

  if (data?.user?.id) {
    targetUserId = data.user.id;
  } else if (
    error &&
    (error.message.toLowerCase().includes("already") ||
      error.message.toLowerCase().includes("registered") ||
      error.message.toLowerCase().includes("exists"))
  ) {
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existingProfile?.id) {
      targetUserId = existingProfile.id;
      await admin.auth.admin.updateUserById(existingProfile.id, {
        password,
        email_confirm: true,
        user_metadata: {
          role: "instructor",
          first_name: firstName,
          middle_name: body.middleName?.trim() ?? "",
          last_name: lastName,
          department,
          must_reset_password: true,
        },
      });
    } else {
      return jsonResponse(request, { error: error.message }, { status: 400 });
    }
  } else {
    return jsonResponse(
      request,
      { error: error?.message ?? "Unable to provision the account." },
      { status: 400 }
    );
  }

  if (!targetUserId) {
    return jsonResponse(
      request,
      { error: "Could not resolve user identifier for provisioning." },
      { status: 500 }
    );
  }

  await admin
    .from("profiles")
    .upsert(
      {
        id: targetUserId,
        email,
        first_name: firstName,
        middle_name: body.middleName?.trim() || null,
        last_name: lastName,
        roles: ["instructor"],
        active_view: "instructor",
        department,
        must_reset_password: true,
        is_suspended: false,
      },
      { onConflict: "id" }
    );

  const { data: profile } = await admin
    .from("profiles")
    .select("*")
    .eq("id", targetUserId)
    .maybeSingle();

  const result: UserProfile = profile
    ? mapProfileRow(profile as ProfileRow)
    : {
        id: targetUserId,
        email,
        firstName,
        middleName: body.middleName?.trim() || undefined,
        lastName,
        roles: ["instructor"],
        activeView: "instructor",
        department,
        isSuspended: false,
        mustResetPassword: true,
        createdAt: new Date().toISOString(),
      };

  return jsonResponse(request, { user: result });
}
