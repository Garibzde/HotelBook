import type { Prisma } from "../src/generated/prisma/client.js";

type RoomSeed = Prisma.RoomCreateWithoutHotelInput;
type HotelSeed = Omit<Prisma.HotelCreateInput, "rooms" | "managers" | "images"> & { rooms: RoomSeed[] };

const room = (
  roomNumber: string,
  name: string,
  type: RoomSeed["type"],
  capacity: number,
  pricePerNight: number,
  description: string,
): RoomSeed => ({ roomNumber, name, type, capacity, pricePerNight, description });

// Demo hotels: the names, addresses and phone numbers are fictional.
export const regionalHotels: HotelSeed[] = [
  {
    name: "Lankaran Tea Garden Hotel",
    city: "Lankaran",
    address: "Çay Bağları küçəsi 8",
    description: "Çay plantasiyaları və sitrus bağları arasında sakit bağ oteli.",
    stars: 4,
    phone: "+994 25 000 00 04",
    rooms: [
      room("101", "Garden Single", "SINGLE", 1, 70, "Bağa baxan birnəfərlik otaq."),
      room("102", "Garden Double", "DOUBLE", 2, 105, "Bağa açılan eyvanı olan ikinəfərlik otaq."),
      room("103", "Tea Terrace Twin", "TWIN", 2, 110, "Çay süfrəsi üçün terrası və iki ayrı çarpayısı olan otaq."),
      room("201", "Garden Family Room", "FAMILY", 4, 160, "Dörd nəfərlik ailə üçün geniş otaq."),
      room("202", "Citrus Suite", "SUITE", 3, 210, "Qonaq otağı və sitrus bağına mənzərəsi olan suit."),
    ],
  },
  {
    name: "Khazar Shore Lankaran",
    city: "Lankaran",
    address: "Sahil küçəsi 21",
    description: "Xəzər sahilinə yaxın, ailəvi istirahət üçün rahat otel.",
    stars: 3,
    phone: "+994 25 000 00 05",
    rooms: [
      room("101", "Standard Single", "SINGLE", 1, 55, "Qısa səfərlər üçün rahat birnəfərlik otaq."),
      room("102", "Sea Breeze Double", "DOUBLE", 2, 85, "Dəniz tərəfə baxan ikinəfərlik otaq."),
      room("201", "Coastal Twin", "TWIN", 2, 90, "İki ayrı çarpayısı olan işıqlı otaq."),
      room("202", "Coastal Family Room", "FAMILY", 5, 140, "Beş nəfərə qədər ailə üçün sahil otağı."),
    ],
  },
  {
    name: "Shusha Fortress Hotel",
    city: "Shusha",
    address: "Qala küçəsi 3",
    description: "Şuşa qalasının yaxınlığında, dağ mənzərəli beşulduzlu otel.",
    stars: 5,
    phone: "+994 26 000 00 06",
    rooms: [
      room("101", "Classic Single", "SINGLE", 1, 120, "Klassik üslubda birnəfərlik otaq."),
      room("201", "Fortress View Double", "DOUBLE", 2, 185, "Qala divarlarına baxan ikinəfərlik otaq."),
      room("202", "Classic Twin", "TWIN", 2, 190, "İki ayrı çarpayısı olan klassik otaq."),
      room("301", "Mountain Family Room", "FAMILY", 4, 270, "Dağ mənzərəli geniş ailə otağı."),
      room("401", "Karabakh Suite", "SUITE", 3, 380, "Qonaq otağı və panoram pəncərələri olan suit."),
    ],
  },
  {
    name: "Khari Bulbul Guest House",
    city: "Shusha",
    address: "Xarıbülbül küçəsi 14",
    description: "Cıdır düzünə gəzinti üçün əlverişli, milli üslubda qonaq evi.",
    stars: 3,
    phone: "+994 26 000 00 07",
    rooms: [
      room("101", "Cozy Single", "SINGLE", 1, 75, "Kiçik və rahat birnəfərlik otaq."),
      room("102", "Khari Bulbul Double", "DOUBLE", 2, 115, "Milli naxışlarla bəzədilmiş ikinəfərlik otaq."),
      room("201", "Courtyard Twin", "TWIN", 2, 120, "Həyətə baxan, iki ayrı çarpayılı otaq."),
      room("202", "Guest House Family Room", "FAMILY", 4, 170, "Dörd nəfərlik ailə otağı."),
    ],
  },
  {
    name: "Ismayilli Forest Resort",
    city: "Ismayilli",
    address: "Meşə yolu 17",
    description: "Meşənin içində kotecləri və dağ havası olan istirahət mərkəzi.",
    stars: 5,
    phone: "+994 20 000 00 08",
    rooms: [
      room("101", "Forest View Double", "DOUBLE", 2, 170, "Meşəyə baxan ikinəfərlik otaq."),
      room("102", "Forest View Twin", "TWIN", 2, 175, "Meşə mənzərəli, iki ayrı çarpayılı otaq."),
      room("201", "Fireplace Suite", "SUITE", 3, 340, "Kaminli qonaq otağı olan suit."),
      room("C1", "Family Cottage", "FAMILY", 5, 300, "Beş nəfərə qədər ailə üçün ayrıca kotec."),
      room("C2", "Large Forest Cottage", "FAMILY", 8, 450, "Səkkiz nəfərlik qrup üçün iri meşə koteci."),
    ],
  },
  {
    name: "Lahij Craftsmen Inn",
    city: "Ismayilli",
    address: "Lahıc qəsəbəsi, Misgərlər küçəsi 9",
    description: "Lahıcın daş küçələrində, misgər emalatxanalarına yaxın qonaq evi.",
    stars: 3,
    phone: "+994 20 000 00 09",
    rooms: [
      room("101", "Stone Wall Single", "SINGLE", 1, 50, "Daş divarlı birnəfərlik otaq."),
      room("102", "Craftsman Double", "DOUBLE", 2, 80, "Mis əşyalarla bəzədilmiş ikinəfərlik otaq."),
      room("201", "Mountain Twin", "TWIN", 2, 85, "Dağa baxan, iki ayrı çarpayılı otaq."),
      room("202", "Traditional Family Room", "FAMILY", 4, 125, "Ənənəvi üslubda ailə otağı."),
    ],
  },
  {
    name: "Ilisu Valley Resort",
    city: "Qakh",
    address: "İlisu kəndi, Şəlalə yolu 6",
    description: "İlisu vadisində, dağ və şəlalə marşrutlarına yaxın otel.",
    stars: 4,
    phone: "+994 24 000 00 10",
    rooms: [
      room("101", "Valley Single", "SINGLE", 1, 75, "Vadiyə baxan birnəfərlik otaq."),
      room("102", "Valley View Double", "DOUBLE", 2, 115, "Vadi mənzərəli, eyvanlı ikinəfərlik otaq."),
      room("201", "Hiker Twin", "TWIN", 2, 120, "Gəzinti həvəskarları üçün iki ayrı çarpayılı otaq."),
      room("202", "Valley Suite", "SUITE", 3, 230, "Geniş terrası olan suit."),
      room("C1", "Riverside Family Cottage", "FAMILY", 6, 240, "Çay kənarında altı nəfərlik ailə koteci."),
    ],
  },
  {
    name: "Qakh Old Street Hotel",
    city: "Qakh",
    address: "İçəri Bazar küçəsi 11",
    description: "Qaxın tarixi hissəsində, daş memarlıqlı kiçik otel.",
    stars: 3,
    phone: "+994 24 000 00 11",
    rooms: [
      room("101", "Standard Single", "SINGLE", 1, 50, "Sakit birnəfərlik otaq."),
      room("102", "Old Street Double", "DOUBLE", 2, 78, "Tarixi küçəyə baxan ikinəfərlik otaq."),
      room("201", "Old Street Twin", "TWIN", 2, 82, "İki ayrı çarpayısı olan otaq."),
      room("202", "Heritage Family Room", "FAMILY", 4, 120, "Taxta tavanlı ailə otağı."),
    ],
  },
  {
    name: "Quba Apple Garden Hotel",
    city: "Quba",
    address: "Alma Bağları küçəsi 25",
    description: "Alma bağlarının əhatəsində, ailəvi istirahət üçün otel.",
    stars: 4,
    phone: "+994 23 000 00 12",
    rooms: [
      room("101", "Orchard Single", "SINGLE", 1, 80, "Alma bağına baxan birnəfərlik otaq."),
      room("102", "Orchard Double", "DOUBLE", 2, 120, "Bağa açılan eyvanı olan ikinəfərlik otaq."),
      room("201", "Orchard Twin", "TWIN", 2, 125, "Bağ mənzərəli, iki ayrı çarpayılı otaq."),
      room("202", "Orchard Family Room", "FAMILY", 4, 180, "Uşaqlı ailələr üçün geniş otaq."),
      room("301", "Apple Garden Suite", "SUITE", 3, 250, "Qonaq otağı və bağa baxan terrası olan suit."),
    ],
  },
  {
    name: "Qachrash Forest Lodge",
    city: "Quba",
    address: "Qəçrəş meşəsi, Qudyalçay yolu 4",
    description: "Qəçrəş meşəsində, təbiət qoynunda taxta evlər.",
    stars: 4,
    phone: "+994 23 000 00 13",
    rooms: [
      room("101", "Lodge Double", "DOUBLE", 2, 110, "Meşəyə baxan, taxta interyerli otaq."),
      room("102", "Lodge Twin", "TWIN", 2, 115, "İki ayrı çarpayısı olan taxta interyerli otaq."),
      room("C1", "Fireplace Suite", "SUITE", 3, 240, "Kaminli və terraslı suit."),
      room("C2", "Family Cabin", "FAMILY", 6, 260, "Altı nəfərlik ayrıca taxta ev."),
    ],
  },
];

export const regionalRoomCount = regionalHotels.reduce((sum, hotel) => sum + hotel.rooms.length, 0);

export const hotelCreateData = ({ rooms, ...hotel }: HotelSeed): Prisma.HotelCreateInput => ({
  ...hotel,
  rooms: { create: rooms },
});
