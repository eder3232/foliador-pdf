"use client";
import { createActorContext } from "@xstate/react";
import { foliadorMachine } from "@/machine/foliador";

/** El actor de la app vive dentro del árbol de React (ADR 0001: sin actores globales). */
export const Foliador = createActorContext(foliadorMachine);

export const useEnviar = () => Foliador.useActorRef().send;
