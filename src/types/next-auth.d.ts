// Side-effect import keeps this file a module so the declaration below
// AUGMENTS next-auth's types instead of replacing them.
import "next-auth"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      name?: string | null
      email?: string | null
      image?: string | null
    }
  }
}
