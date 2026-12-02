import AsyncStorage from '@react-native-async-storage/async-storage';

import { createSquadCache } from './squad-cache';

export const squadCache = createSquadCache(AsyncStorage);
