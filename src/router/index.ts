import { createRouter, createWebHistory } from 'vue-router'
import TodayView from '../views/TodayView.vue'
import CalendarView from '../views/CalendarView.vue'
import FriendsView from '../views/FriendsView.vue'
import FriendEditView from '../views/FriendEditView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'today',
      component: TodayView,
      meta: { title: 'Сегодня' },
    },
    {
      path: '/calendar',
      name: 'calendar',
      component: CalendarView,
      meta: { title: 'Календарь' },
    },
    {
      path: '/friends',
      name: 'friends',
      component: FriendsView,
      meta: { title: 'Друзья' },
    },
    {
      path: '/friends/new',
      name: 'friend-new',
      component: FriendEditView,
      meta: { title: 'Друзья' },
    },
    {
      path: '/friends/:id/edit',
      name: 'friend-edit',
      component: FriendEditView,
      meta: { title: 'Друзья' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

export default router
