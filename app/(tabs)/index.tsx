import { MaterialIcons } from '@expo/vector-icons'
import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  PanResponder,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { ConversationItem } from '../../src/components/chat/ConversationItem'
import { useBotChat } from '../../src/hooks/useBotChat'
import { useConversations } from '../../src/hooks/useConversations'
import { useAuthStore } from '../../src/stores/authStore'

import type { ChatParticipant, Conversation } from '../../src/types/conversation.types'

// Extract match avatars from conversation participants
function useMatches(conversations: Conversation[] | undefined) {
  const { user } = useAuthStore()
  if (!conversations) return []

  return conversations
    .filter((c) => !c.isGroup)
    .map((c) => {
      const other = c.participants?.find((p: ChatParticipant) => p.id !== user?.id)
      return other
        ? {
            id: other.id,
            name: other.name || other.email?.split('@')[0] || '?',
            picture: other.picture,
          }
        : null
    })
    .filter(Boolean)
    .slice(0, 10)
}

export default function ConversationsScreen() {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { data: conversations, isLoading, isError } = useConversations()
  const { mutate: startBotChat, isPending: isBotLoading } = useBotChat()
  const { user } = useAuthStore() // Lấy user hiện tại để lọc tên người đối diện
  const matches = useMatches(conversations)

  // 1. Thêm state để lưu từ khóa tìm kiếm
  const [searchQuery, setSearchQuery] = useState('')

  const fabSize = 56
  const fabMargin = 20
  const initialFabPosition = useMemo(
    () => ({
      x: Math.max(fabMargin, width - fabSize - fabMargin),
      y: Math.max(fabMargin, height - insets.bottom - fabSize - 96),
    }),
    [fabSize, fabMargin, height, insets.bottom, width],
  )
  const fabPosition = useRef(new Animated.ValueXY(initialFabPosition)).current
  const currentFabPosition = useRef(initialFabPosition)
  const hasMovedFab = useRef(false)

  useEffect(() => {
    if (hasMovedFab.current) return

    fabPosition.setValue(initialFabPosition)
    currentFabPosition.current = initialFabPosition
  }, [fabPosition, initialFabPosition])

  useEffect(() => {
    const listenerId = fabPosition.addListener((value) => {
      currentFabPosition.current = value
    })

    return () => {
      fabPosition.removeListener(listenerId)
    }
  }, [fabPosition])

  const settleFabPosition = useCallback(() => {
    fabPosition.flattenOffset()

    const minX = fabMargin
    const maxX = Math.max(minX, width - fabSize - fabMargin)
    const minY = insets.top + fabMargin
    const maxY = Math.max(minY, height - insets.bottom - fabSize - 88)
    const nextPosition = {
      x: Math.min(Math.max(currentFabPosition.current.x, minX), maxX),
      y: Math.min(Math.max(currentFabPosition.current.y, minY), maxY),
    }

    Animated.spring(fabPosition, {
      toValue: nextPosition,
      useNativeDriver: false,
    }).start()
  }, [fabMargin, fabPosition, fabSize, height, insets.bottom, insets.top, width])

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gestureState) =>
          Math.abs(gestureState.dx) > 4 || Math.abs(gestureState.dy) > 4,
        onPanResponderGrant: () => {
          hasMovedFab.current = true
          fabPosition.extractOffset()
        },
        onPanResponderMove: Animated.event([null, { dx: fabPosition.x, dy: fabPosition.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: () => {
          settleFabPosition()
        },
        onPanResponderTerminate: () => {
          settleFabPosition()
        },
      }),
    [fabPosition, settleFabPosition],
  )

  const handleBotChat = () => {
    startBotChat(undefined, {
      onError: () => {
        Alert.alert('Error', 'Could not open bot conversation. Please try again.')
      },
    })
  }
  // 2. Thêm logic lọc danh sách hội thoại
  const filteredConversations = useMemo(() => {
    if (!conversations) return []
    if (!searchQuery.trim()) return conversations

    const lowerQuery = searchQuery.toLowerCase()

    return conversations.filter((c) => {
      // Nếu là group chat, tìm theo tên group (nếu bạn có trường name cho group)
      if (c.isGroup && c.name) {
        return c.name.toLowerCase().includes(lowerQuery)
      }

      // Nếu là chat 1-1, tìm theo tên người đối diện
      const otherParticipant = c.participants?.find((p: ChatParticipant) => p.id !== user?.id)
      const otherName = otherParticipant?.name || otherParticipant?.email?.split('@')[0] || ''

      return otherName.toLowerCase().includes(lowerQuery)
    })
  }, [conversations, searchQuery, user?.id])

  const renderConversationItem = useCallback(
    ({ item }: { item: Conversation }) => <ConversationItem conversation={item} />,
    [],
  )

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-bg-primary">
        <ActivityIndicator color="#FF6B2C" size="large" />
      </View>
    )
  }

  if (isError) {
    return (
      <View className="flex-1 items-center justify-center bg-bg-primary">
        <Text className="text-status-error font-medium text-md">Failed to load conversations</Text>
      </View>
    )
  }

  return (
    <SafeAreaView className="flex-1 bg-bg-primary">
      {/* Header */}
      <View className="flex-row items-center justify-between px-5 pt-4 pb-4 z-10">
        <Text className="text-text-primary font-bold text-display">Messages</Text>
        <View className="flex-row items-center gap-3">
          {/* Compose button */}
          <TouchableOpacity className="w-10 h-10 rounded-full bg-surface-card items-center justify-center">
            <MaterialIcons name="edit" size={24} color="#f8fafc" />
          </TouchableOpacity>
        </View>
      </View>

      {/* List */}
      <View className="flex-1 z-10">
        <FlatList
          data={conversations || []}
          renderItem={({ item }) => <ConversationItem conversation={item} />}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={10}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={true}
          ListEmptyComponent={
            <View className="items-center p-8">
              <Text className="text-text-secondary font-sans text-base2">
                No conversations yet. Start chatting!
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}
              >
                {matches.map((match: any) => (
                  <View key={match.id} className="items-center" style={{ width: 64 }}>
                    {match.picture ? (
                      <Image
                        source={{ uri: match.picture }}
                        className="w-14 h-14 rounded-full bg-surface-card"
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-14 h-14 rounded-full bg-surface-card items-center justify-center">
                        <Text className="text-text-primary font-semibold text-xl">
                          {match.name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text
                      className="text-text-primary font-medium text-xs2 mt-1.5"
                      numberOfLines={1}
                    >
                      {match.name}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          }
        />
      </View>

      <Animated.View
        className="absolute z-20"
        style={{
          transform: fabPosition.getTranslateTransform(),
        }}
        {...panResponder.panHandlers}
      >
        <TouchableOpacity
          className="w-14 h-14 rounded-full bg-brand items-center justify-center"
          onPress={handleBotChat}
          disabled={isBotLoading}
          activeOpacity={0.85}
          style={{
            width: fabSize,
            height: fabSize,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.28,
            shadowRadius: 10,
            elevation: 8,
          }}
        >
          {isBotLoading ? (
            <ActivityIndicator color="#f8fafc" size="small" />
          ) : (
            <MaterialIcons name="smart-toy" size={26} color="#f8fafc" />
          )}
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  )
}
