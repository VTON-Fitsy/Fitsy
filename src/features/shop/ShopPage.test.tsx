import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { garmentApi } from '../../services/garment-api'
import { shopApi, type ShopProduct } from '../../services/shop-api'
import { ShopPage } from './ShopPage'
import { BuyerDetails } from './ShopProductDetails'

vi.mock('../../services/garment-api', () => ({ garmentApi: { list: vi.fn() } }))

const product: ShopProduct = {
  id: 'a', platform: 'shopee', title: 'Áo dệt', priceVnd: 150000, imageUrl: null, buyUrl: '/go/a',
  details: { collection: 'local-workshop', maker: 'Xưởng Mẫu', origin: 'Huế', material: 'Lụa', garmentCategory: 'tops' },
}

describe('Shop details', () => {
  it('combines collection filters with accent-insensitive partner search', async () => {
    const list = vi.spyOn(shopApi, 'list').mockResolvedValue([product, { ...product, id: 'b', title: 'Giày', details: undefined }])
    try {
      render(<ShopPage user={{ id: 'viewer', role: 'user', displayName: 'An', email: 'a@example.com', createdAt: '', status: 'active' }} />)
      expect(await screen.findByText('Giày')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Xưởng địa phương' }))
      expect(screen.queryByText('Giày')).not.toBeInTheDocument()
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'xuong hue lua' } })
      expect(screen.getByText('Áo dệt')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Mua trên Shopee' })).toHaveAttribute('href', '/go/a')
      expect(garmentApi.list).not.toHaveBeenCalled()
    } finally {
      list.mockRestore()
    }
  })

  it('loads wardrobe suggestions on demand and only shows complementary categories', async () => {
    const garment = {
      id: 'one', name: 'Jeans', category: 'bottoms' as const, frontProcessedUrl: '', frontOriginalUrl: '/uploads/jeans.webp',
      backProcessedUrl: null, backOriginalUrl: null, createdAt: '',
    }
    vi.mocked(garmentApi.list).mockResolvedValue([garment, { ...garment, id: 'two', category: 'tops', name: 'Tee' }])
    render(<BuyerDetails product={product} language="en" />)
    expect(screen.getByText('Huế')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read policies' })).toHaveAttribute('href', '/chinh-sach?muc=shopping')
    fireEvent.click(screen.getByRole('button', { name: 'Try styling it with your wardrobe' }))
    expect(await screen.findByText('Jeans')).toBeInTheDocument()
    expect(screen.queryByText('Tee')).not.toBeInTheDocument()
    expect(screen.getByAltText('')).toHaveAttribute('src', '/uploads/jeans.webp?w=160')
  })
})
