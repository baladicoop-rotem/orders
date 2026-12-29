import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    userId: number;
    isAdmin: boolean;
    isVolunteer: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: number;
    isAdmin?: boolean;
    isVolunteer?: boolean;
  }
}
