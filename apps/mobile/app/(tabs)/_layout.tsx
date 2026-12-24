import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { useAuth } from "../../src/auth/AuthContext";

function SignOutHeaderButton() {
  const { user, signOut } = useAuth();
  const firstName = user?.name?.trim().split(/\s+/)[0] || "Account";

  function confirmSignOut() {
    Alert.alert("Sign out", `Sign out from ${user?.email || firstName}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => {
          void signOut();
        },
      },
    ]);
  }

  return (
    <Pressable style={styles.signOutBtn} onPress={confirmSignOut}>
      <Text style={styles.signOutName} numberOfLines={1}>
        {firstName}
      </Text>
      <Ionicons name="log-out-outline" size={18} color="#0F766E" />
    </Pressable>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "#0F766E",
        tabBarInactiveTintColor: "#64748B",
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E2E8F0",
          height: 60,
          paddingBottom: 6,
          paddingTop: 6,
        },
        headerStyle: {
          backgroundColor: "#FFFFFF",
        },
        headerTitleStyle: {
          fontWeight: "700",
          color: "#0F172A",
        },
        headerShadowVisible: false,
        headerRight: () => <SignOutHeaderButton />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Friends",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="people"
              size={size}
              color={typeof color === "string" ? color : undefined}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="receipt"
              size={size}
              color={typeof color === "string" ? color : undefined}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginRight: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#F0FDFA",
  },
  signOutName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0F766E",
    maxWidth: 90,
  },
});
