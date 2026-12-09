import { randomBytes } from "node:crypto";
import { blankProfile, type Candidate, type Status } from "@sazon/screening";
import { ORGANIZATION_ID } from "./auth";

type DemoPerson = {
  id: string;
  fullName: string;
  phone: string;
  status: Status;
  summary: string;
  city?: string;
  hasLicense?: boolean;
};

/** Local-only dummy people so the board has faces to show in file-store mode. */
const DEMO: DemoPerson[] = [
  {
    id: "demo-ana-ruiz",
    fullName: "Ana Ruiz",
    phone: "+34600111001",
    status: "hr_interview",
    summary: "Ana Ruiz · Madrid · licencia sí · full-time · 2 años · Glovo",
    city: "Madrid",
    hasLicense: true,
  },
  {
    id: "demo-luis-mora",
    fullName: "Luis Mora",
    phone: "+34600111002",
    status: "rejected",
    summary: "Luis Mora · licencia no",
    hasLicense: false,
  },
  {
    id: "demo-marta-diaz",
    fullName: "Marta Díaz",
    phone: "+34600111003",
    status: "screening",
    summary: "Marta Díaz · Guadalajara · licencia sí",
    city: "Guadalajara",
    hasLicense: true,
  },
  {
    id: "demo-diego-soto",
    fullName: "Diego Soto",
    phone: "+34600111004",
    status: "contacted",
    summary: "Diego Soto · pendiente de ciudad",
    hasLicense: true,
  },
  {
    id: "demo-sofia-vega",
    fullName: "Sofía Vega",
    phone: "+52555111005",
    status: "interested",
    summary: "Sofía Vega · CDMX · part-time",
    city: "Ciudad de México",
    hasLicense: true,
  },
];

export function buildDemoCandidates(recruiterId: string): Candidate[] {
  const now = new Date().toISOString();
  return DEMO.map((person, index) => {
    const created = new Date(Date.parse(now) - (DEMO.length - index) * 60_000).toISOString();
    return {
      id: person.id,
      clientSlug: "grupo-sazon",
      organizationId: ORGANIZATION_ID,
      recruiterId,
      invitedBy: {
        uid: recruiterId,
        email: `${recruiterId}@hr-challenge.test`,
        name: "Demo",
      },
      channel: "whatsapp" as const,
      phone: person.phone,
      language: "es" as const,
      status: person.status,
      profile: {
        ...blankProfile(),
        fullName: person.fullName,
        hasLicense: person.hasLicense,
        city: person.city,
        country: person.city === "Madrid" ? ("ES" as const) : person.city ? ("MX" as const) : undefined,
        cityInZone: person.city ? true : undefined,
      },
      messages: [
        {
          role: "assistant" as const,
          body: `hola ${person.fullName.split(" ")[0]?.toLowerCase() ?? ""}, soy Nuria, de Grupo Sazón.`,
          at: created,
        },
      ],
      token: randomBytes(16).toString("hex"),
      tokenActive: true,
      cadenceSalt: 1 + (index % 30),
      pendingConfirm: null,
      awaiting: "fullName",
      summary: person.summary,
      slots: [],
      emotion: "neutral" as const,
      nudgeSent: false,
      createdAt: created,
      updatedAt: created,
    };
  });
}

export function isDemoCandidateId(id: string): boolean {
  return id.startsWith("demo-");
}
