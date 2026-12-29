export type InventoryReportEntry = {
  id: string;
  quantity: number | null;
  levelValue?: number | null;
  quantitySource: string;
  action: string | null;
  entryStatus: string | null;
  novelty: string | null;
  productSnapshot: {
    name?: string;
    orderName?: string | null;
    category?: string | null;
    categorySortOrder?: number | null;
    minimum?: number | null;
    measurementType?: "units" | "scale";
    scaleMinimum?: number | null;
  };
};

export type InventoryReportSession = {
  area: string;
  turnDate: string;
  closedAt: string | null;
  ownerName: string | null;
  summary: string | null;
  notes: string | null;
};

export type InventoryReport = {
  message: string;
  plainText: string;
};

type Destination = "Hacer" | "Reponer" | "Porcionar" | "Pedidos";

const knownQuantitySources = new Set(["entered", "carried", "legacy", "level"]);

function normalized(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("es");
}

function cleanLine(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

const scaleLabels = ["Poquito", "Casi medio", "Medio", "Más de medio", "Lleno"];

function areaLabel(area: string) {
  const labels: Record<string, string> = {
    cocina: "COCINA",
    bar: "BAR",
    mesero: "MESEROS",
  };
  return labels[area] ?? area.toLocaleUpperCase("es");
}

function turnDateLabel(turnDate: string) {
  const [year, month, day] = turnDate.split("-").map(Number);
  if (!year || !month || !day) return turnDate;
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function closeTimeLabel(closedAt: string | null) {
  if (!closedAt) return "";
  const date = new Date(closedAt);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function destinationFor(entry: InventoryReportEntry): Destination | null {
  const action = normalized(entry.action ?? entry.entryStatus ?? "");
  const category = normalized(entry.productSnapshot.category ?? "");
  const name = normalized(entry.productSnapshot.name ?? "");
  const isPrepared = category === "preparados";

  if (entry.productSnapshot.measurementType === "scale") {
    if (action === "no hay") {
      return name === "jamon"
        ? null
        : isPrepared
          ? "Hacer"
          : "Reponer";
    }
    if (
      entry.quantitySource === "level" &&
      entry.levelValue !== null &&
      entry.levelValue !== undefined &&
      entry.productSnapshot.scaleMinimum != null &&
      entry.levelValue < entry.productSnapshot.scaleMinimum
    ) {
      return name === "jamon"
        ? null
        : isPrepared
          ? "Hacer"
          : "Pedidos";
    }
    if (
      entry.quantitySource === "level" &&
      entry.levelValue === 0 &&
      entry.productSnapshot.scaleMinimum == null
    ) {
      return name === "jamon" ? null : "Reponer";
    }
  }

  if (action === "por porcionar") return "Porcionar";
  if (isPrepared) {
    if (action === "hacer" || action === "no hay") return "Hacer";
    if (action === "poco") return "Reponer";
    return null;
  }
  if (action === "poco") return "Reponer";
  if (name === "jamon") return null;
  if (action === "pedir" || action === "no hay") return "Pedidos";

  if (
    entry.quantity !== null &&
    knownQuantitySources.has(entry.quantitySource) &&
    (entry.quantity === 0 ||
      (entry.productSnapshot.minimum != null &&
        entry.quantity < entry.productSnapshot.minimum))
  ) {
    return "Pedidos";
  }
  return null;
}

function productLabel(entry: InventoryReportEntry, forOrder = false) {
  const name = cleanLine(
    forOrder
      ? entry.productSnapshot.orderName || entry.productSnapshot.name
      : entry.productSnapshot.name,
  );
  return name || "Producto";
}

export function buildInventoryReport(
  session: InventoryReportSession,
  entries: readonly InventoryReportEntry[],
): InventoryReport {
  const inventoryGroups = new Map<
    string,
    { sortOrder: number | null; products: string[] }
  >();
  const orders = new Map<
    string,
    { sortOrder: number | null; products: string[] }
  >();
  const tasks = new Map<Exclude<Destination, "Pedidos">, string[]>([
    ["Hacer", []],
    ["Reponer", []],
    ["Porcionar", []],
  ]);
  const novelties: string[] = [];

  for (const entry of entries) {
    const name = productLabel(entry);
    const category = cleanLine(entry.productSnapshot.category) || "Otros";
    let displayValue = "";
    if (entry.productSnapshot.measurementType === "scale") {
      if (entry.quantitySource === "level" && entry.levelValue != null) {
        displayValue = scaleLabels[entry.levelValue] ?? "";
      } else if (
        (entry.action ?? entry.entryStatus ?? "").toLocaleLowerCase("es") === "no hay"
      ) {
        displayValue = "No hay";
      }
    } else if (
      entry.quantity !== null &&
      knownQuantitySources.has(entry.quantitySource)
    ) {
      displayValue = String(entry.quantity);
    } else if (
      (entry.action ?? entry.entryStatus ?? "").toLocaleLowerCase("es") === "no hay"
    ) {
      displayValue = "0";
    }
    if (displayValue) {
      const group = inventoryGroups.get(category) ?? {
        sortOrder: entry.productSnapshot.categorySortOrder ?? null,
        products: [],
      };
      if (
        group.sortOrder === null &&
        entry.productSnapshot.categorySortOrder != null
      ) {
        group.sortOrder = entry.productSnapshot.categorySortOrder;
      }
      group.products.push(`${name}: ${displayValue}`);
      inventoryGroups.set(category, group);
    }

    const destination = destinationFor(entry);
    if (destination === "Pedidos") {
      const category = cleanLine(entry.productSnapshot.category) || "Otros";
      const group = orders.get(category) ?? {
        sortOrder: entry.productSnapshot.categorySortOrder ?? null,
        products: [],
      };
      if (
        group.sortOrder === null &&
        entry.productSnapshot.categorySortOrder != null
      ) {
        group.sortOrder = entry.productSnapshot.categorySortOrder;
      }
      group.products.push(productLabel(entry, true));
      orders.set(category, group);
    } else if (destination) {
      tasks.get(destination)?.push(productLabel(entry));
    }

    const novelty = cleanLine(entry.novelty);
    if (novelty) {
      novelties.push(`${productLabel(entry)}: ${novelty}`);
    }
  }

  const sections: { formatted: string[]; plain: string[] }[] = [];
  if (inventoryGroups.size) {
    const formatted = ["*INVENTARIO*"];
    const plain = ["INVENTARIO"];
    const orderedGroups = [...inventoryGroups.entries()].sort(([a, groupA], [b, groupB]) => {
      if (a === "Otros") return b === "Otros" ? 0 : 1;
      if (b === "Otros") return -1;
      return (
        (groupA.sortOrder ?? Number.MAX_SAFE_INTEGER) -
          (groupB.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.localeCompare(b, "es")
      );
    });
    for (const [category, group] of orderedGroups) {
      formatted.push("", `*${category}*`);
      plain.push("", category);
      for (const product of group.products.sort((a, b) => a.localeCompare(b, "es"))) {
        formatted.push(`• ${product}`);
        plain.push(`• ${product}`);
      }
    }
    sections.push({ formatted, plain });
  }
  if (orders.size) {
    const formatted = ["*🛒 PEDIDOS*"];
    const plain = ["🛒 PEDIDOS"];
    const orderedGroups = [...orders.entries()].sort(([a, groupA], [b, groupB]) => {
      if (a === "Otros") return b === "Otros" ? 0 : 1;
      if (b === "Otros") return -1;
      return (
        (groupA.sortOrder ?? Number.MAX_SAFE_INTEGER) -
          (groupB.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.localeCompare(b, "es")
      );
    });
    for (const [category, group] of orderedGroups) {
      formatted.push("", `*${category}*`);
      plain.push("", category);
      const products = group.products;
      for (const product of products.sort((a, b) => a.localeCompare(b, "es"))) {
        formatted.push(`• ${product}`);
        plain.push(`• ${product}`);
      }
    }
    sections.push({ formatted, plain });
  }

  const taskLines = (
    label: Exclude<Destination, "Pedidos">,
    formatted: string[],
    plain: string[],
  ) => {
    const products = tasks.get(label) ?? [];
    if (!products.length) return;
    formatted.push(
      "",
      `*${label}*`,
      ...products
        .sort((a, b) => a.localeCompare(b, "es"))
        .map((product) => `• ${product}`),
    );
    plain.push("", label, ...products.map((product) => `• ${product}`));
  };
  const formattedTasks: string[] = ["*📋 SIGUIENTE TURNO*"];
  const plainTasks: string[] = ["📋 SIGUIENTE TURNO"];
  taskLines("Hacer", formattedTasks, plainTasks);
  taskLines("Reponer", formattedTasks, plainTasks);
  taskLines("Porcionar", formattedTasks, plainTasks);
  if (formattedTasks.length > 1) {
    sections.push({ formatted: formattedTasks, plain: plainTasks });
  }

  if (novelties.length) {
    const sorted = novelties.sort((a, b) => a.localeCompare(b, "es"));
    sections.push({
      formatted: ["*⚠️ NOVEDADES*", ...sorted.map((line) => `• ${line}`)],
      plain: ["⚠️ NOVEDADES", ...sorted.map((line) => `• ${line}`)],
    });
  }

  const optionalFormatted: string[] = [];
  const optionalPlain: string[] = [];
  const summary = cleanLine(session.summary);
  if (summary) {
    optionalFormatted.push(`*Resumen:* ${summary}`);
    optionalPlain.push(`Resumen: ${summary}`);
  }

  const note = cleanLine(session.notes);
  if (note) {
    optionalFormatted.push(`*Nota:* ${note}`);
    optionalPlain.push(`Nota: ${note}`);
  }
  if (optionalFormatted.length) {
    sections.push({ formatted: optionalFormatted, plain: optionalPlain });
  }

  const metadata = [
    cleanLine(session.ownerName),
    closeTimeLabel(session.closedAt),
  ].filter(Boolean);
  const header = `*INVENTARIO ${areaLabel(session.area)} – ${turnDateLabel(session.turnDate)}*`;
  const plainHeader = `INVENTARIO ${areaLabel(session.area)} – ${turnDateLabel(session.turnDate)}`;
  const formattedHeader = [
    header,
    ...(metadata.length ? [`_${metadata.join(" · ")}_`] : []),
  ];
  const plainMetadata = metadata.join(" · ");

  if (!sections.length) {
    return {
      message: [...formattedHeader, "", "Sin pendientes"].join("\n"),
      plainText: [
        plainHeader,
        ...(plainMetadata ? [plainMetadata] : []),
        "",
        "Sin pendientes",
      ].join("\n"),
    };
  }

  return {
    message: [
      ...formattedHeader,
      "",
      sections.map((section) => section.formatted.join("\n")).join("\n\n"),
    ].join("\n"),
    plainText: [
      plainHeader,
      ...(plainMetadata ? [plainMetadata] : []),
      "",
      sections.map((section) => section.plain.join("\n")).join("\n\n"),
    ].join("\n"),
  };
}
