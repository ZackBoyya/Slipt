import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#0F766E",
          headerTitleStyle: { fontWeight: "700", color: "#0F172A" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: "#F8FAFC" },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="friends/[id]"
          options={{
            title: "Friend Ledger",
            headerBackTitle: "Friends",
          }}
        />
      </Stack>
    </>
  );
}
