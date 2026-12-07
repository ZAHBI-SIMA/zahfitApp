import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default function ConnexionPage() {
  return (
    <Card>
      <CardHeader className="justify-items-center text-center">
        <CardTitle>
          <h1>Heureux de vous revoir</h1>
        </CardTitle>
        <CardDescription>Connectez-vous à votre espace ZAHFIT.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm />
      </CardContent>
    </Card>
  );
}
