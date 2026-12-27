import type { Sex } from './types.ts';

/** Enough of each that one run never repeats a given or a family name. */
export const GIVEN_NAMES: Readonly<Record<Sex, readonly string[]>> = {
  female: [
    'Adele', 'Amina', 'Beatriz', 'Bronwyn', 'Carla', 'Celeste', 'Daria', 'Delphine', 'Edith', 'Elif',
    'Esme', 'Farah', 'Fiona', 'Greta', 'Hana', 'Hilde', 'Imogen', 'Ingrid', 'Ioana', 'Jamila',
    'Joanna', 'Katya', 'Keiko', 'Leila', 'Linnea', 'Lucia', 'Mabel', 'Marguerite', 'Mei', 'Miriam',
    'Nadia', 'Nerys', 'Nkechi', 'Odile', 'Olga', 'Paloma', 'Priya', 'Quyen', 'Renata', 'Rosalind',
    'Saoirse', 'Selma', 'Sunita', 'Tamsin', 'Thandiwe', 'Ursula', 'Valentina', 'Wanda', 'Yasmin', 'Zofia',
  ],
  male: [
    'Abel', 'Anders', 'Anton', 'Baptiste', 'Bashir', 'Callum', 'Cedric', 'Dmitri', 'Duarte', 'Edwin',
    'Emeka', 'Fabian', 'Farid', 'Gaspard', 'Goran', 'Hamish', 'Hassan', 'Henrik', 'Ignacio', 'Isaac',
    'Jarek', 'Joaquin', 'Kofi', 'Kwame', 'Laszlo', 'Leon', 'Lorenzo', 'Magnus', 'Marek', 'Mateo',
    'Nikhil', 'Nils', 'Omar', 'Osvaldo', 'Pascal', 'Piotr', 'Quentin', 'Rafael', 'Ravi', 'Rhys',
    'Samir', 'Silas', 'Stefan', 'Tadeo', 'Teodor', 'Tuan', 'Umberto', 'Viktor', 'Wendell', 'Yusuf',
  ],
};

export const FAMILY_NAMES: readonly string[] = [
  'Abbott', 'Achterberg', 'Adeyemi', 'Almeida', 'Arslan', 'Banerjee', 'Bellweather', 'Bergstrom',
  'Boateng', 'Calloway', 'Castellano', 'Chaudhry', 'Corrigan', 'Dalgaard', 'Desrosiers', 'Dimitrov',
  'Eastman', 'Ekwueme', 'Farrow', 'Fontaine', 'Galanis', 'Grimshaw', 'Haddad', 'Halloran', 'Horvath',
  'Ibarra', 'Iyer', 'Jankowski', 'Karlsen', 'Kovalenko', 'Lachance', 'Lindqvist', 'Lowry', 'Marchetti',
  'Mbeki', 'Merriweather', 'Moreau', 'Nakagawa', 'Navarro', 'Novak', 'Oduya', 'Okafor', 'Pellegrin',
  'Petrosyan', 'Quintero', 'Rahimi', 'Rask', 'Sandoval', 'Sato', 'Schreiber', 'Shevchuk', 'Sorensen',
  'Tanaka', 'Thackeray', 'Tran', 'Ueda', 'Vasquez', 'Voss', 'Whitlock', 'Yilmaz', 'Zielinski',
];
