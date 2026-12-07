import React, { useEffect } from 'react';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { colors } from './src/theme/colors';
import HomeScreen from './src/screens/HomeScreen';
import AcademicsScreen from './src/screens/AcademicsScreen';
import NotesScreen from './src/screens/NotesScreen';
import DocumentsScreen from './src/screens/DocumentsScreen';
import MoreScreen from './src/screens/MoreScreen';
import CalculatorScreen from './src/screens/CalculatorScreen';
import CP9Screen from './src/screens/CP9Screen';
import { setupNotifications, rescheduleAll } from './src/utils/reminders';
import { loadCustomSchedule } from './src/utils/schedule';

const Tab = createBottomTabNavigator();

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  Home: 'home',
  Academics: 'school',
  Notes: 'document-text',
  Documents: 'folder',
  More: 'grid',
  Calculator: 'calculator',
  CP9: 'sparkles',
};

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.background, card: colors.card, border: colors.border, primary: colors.accent },
};

function MainTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textDim,
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginBottom: 2 },
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 6),
          paddingTop: 6,
        },
        tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name]} size={size} color={color} />,
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Academics" component={AcademicsScreen} />
      <Tab.Screen name="Notes" component={NotesScreen} />
      <Tab.Screen name="Documents" component={DocumentsScreen} />
      <Tab.Screen name="More" component={MoreScreen} />
      <Tab.Screen name="Calculator" component={CalculatorScreen} options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
      <Tab.Screen name="CP9" component={CP9Screen} options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
    </Tab.Navigator>
  );
}

export default function App() {
  useEffect(() => {
    setupNotifications();
    loadCustomSchedule().then(() => rescheduleAll()).catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={theme}>
        <StatusBar style="light" />
        <MainTabs />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
