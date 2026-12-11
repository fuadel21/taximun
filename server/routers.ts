import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { supabase } from "./supabase-client";
import { TRPCError } from "@trpc/server";
import { systemRouter } from "./_core/systemRouter";
import { createDevSession, destroyDevSession, isLocalModeActive, resetLocalDemo } from "./local-mode";

// Helper to create role-based procedures
const passengerProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (ctx.user?.role !== "passenger") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const driverProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (ctx.user?.role !== "driver") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (ctx.user?.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

export const appRouter = router({
  system: systemRouter,

  // Auth procedures
  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user),

    // Modo demo local: acceso rápido por rol sin Supabase/Manus OAuth.
    // Solo disponible cuando no hay SUPABASE_URL configurada.
    devLogin: publicProcedure
      .input(
        z.object({
          role: z.enum(["passenger", "driver", "admin"]),
          name: z.string().trim().min(2).max(60).nullish(),
          driverIndex: z.number().int().min(1).max(4).nullish(),
        })
      )
      .mutation(({ ctx, input }) => {
        if (!isLocalModeActive()) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "El acceso rápido solo está disponible en modo demo local.",
          });
        }
        const user = createDevSession(ctx.res, input.role, input.name, input.driverIndex);
        return user;
      }),

    // Modo demo local: reinicia los datos de demostración a su estado inicial.
    devReset: publicProcedure.mutation(() => {
      if (!isLocalModeActive()) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Solo disponible en modo demo local." });
      }
      return resetLocalDemo();
    }),

    logout: publicProcedure.mutation(({ ctx }) => {
      if (isLocalModeActive()) {
        destroyDevSession(ctx.req, ctx.res);
      }
      ctx.res.clearCookie("auth-token", {
        httpOnly: true,
        secure: true,
        sameSite: "none",
        path: "/",
      });
      return { success: true };
    }),

    setRole: protectedProcedure
      .input(
        z.object({
          role: z.enum(["passenger", "driver", "admin"]),
          language: z.enum(["es", "ca", "en"]).optional(),
          phoneNumber: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { error } = await supabase
          .from("users")
          .upsert({
            id: ctx.user?.id,
            role: input.role,
            language: input.language || "es",
            phone_number: input.phoneNumber,
          })
          .eq("id", ctx.user?.id);

        if (error) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: error.message,
          });
        }

        // Create role-specific profile
        if (input.role === "passenger") {
          await supabase.from("passengers").insert({
            id: ctx.user?.id,
          });
        } else if (input.role === "driver") {
          await supabase.from("drivers").insert({
            id: ctx.user?.id,
            status: "offline",
          });
        }

        return { success: true };
      }),

    setLanguage: protectedProcedure
      .input(z.enum(["es", "ca", "en"]))
      .mutation(async ({ ctx, input }) => {
        await supabase
          .from("users")
          .update({ language: input })
          .eq("id", ctx.user?.id);

        return { success: true };
      }),
  }),

  // Passenger procedures
  // ── Rutas legacy (passenger/driver/admin/public) eliminadas ────────────────
  // Usaban tablas borradas (users, rides, drivers, passengers, ratings, taxis)
  // y devolvían 404 en producción. Todo el producto usa `system.taxi*`.
  // Ver: taximun-fases/05-codigo-muerto/
});

export type AppRouter = typeof appRouter;
