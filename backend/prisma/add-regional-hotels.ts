import { prisma } from "../src/lib/prisma.js";
import { hotelCreateData, regionalHotels } from "./regional-hotels.js";

// Unlike seed.ts this deletes and changes nothing: it only adds the hotels that are missing.
async function main() {
  const added = await prisma.$transaction(async (tx) => {
    const names: string[] = [];
    for (const hotel of regionalHotels) {
      const existing = await tx.hotel.findFirst({ where: { name: hotel.name, city: hotel.city }, select: { id: true } });
      if (existing) continue;
      await tx.hotel.create({ data: hotelCreateData(hotel) });
      names.push(`${hotel.city}: ${hotel.name} (${hotel.rooms.length} rooms)`);
    }
    return names;
  }, { timeout: 30_000 });

  console.log(added.length > 0 ? `Added ${added.length} hotels:\n${added.join("\n")}` : "All regional hotels already exist");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
