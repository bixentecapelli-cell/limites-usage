/** Une fenêtre de limite telle que le mod la garde. */
export type Fenetre = {
  /** `five_hour` ou `seven_day`. */
  kind: string
  /** Pourcentage utilisé, 0 à 100. */
  percentUsed: number
  /** Remise à zéro, ISO 8601. */
  resetsAt?: string
}

declare module 'claude-code' {
  interface PluginState {
    'limites-usage': {
      /** Les fenêtres 5 h et semaine de la dernière mesure. */
      fenetres: Fenetre[]
      /** L'heure du dernier tic, en millisecondes, pour le temps restant. */
      maintenant: number
    }
  }
}
