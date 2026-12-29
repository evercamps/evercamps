import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import axios from 'axios';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

// The Display order page (ADR-0017): the products the storefront lists, in
// display order. The organiser drags them into place; saving numbers them
// 10, 20, 30, ...

interface Product {
  uuid: string;
  name?: string;
  image?: { thumb?: string } | null;
  inventory?: {
    // null: the product does not manage its stock
    stock?: number | null;
  } | null;
  editUrl?: string;
}

interface DisplayOrderProps {
  displayOrderProducts?: Product[] | null;
  saveProductDisplayOrderApi: string;
}

function move(products: Product[], from: number, to: number): Product[] {
  const next = [...products];
  const [product] = next.splice(from, 1);
  next.splice(to, 0, product);
  return next;
}

function sameOrder(a: Product[], b: Product[]): boolean {
  return a.length === b.length && a.every((p, i) => p.uuid === b[i].uuid);
}

export default function DisplayOrder({
  displayOrderProducts,
  saveProductDisplayOrderApi
}: DisplayOrderProps) {
  const [saved, setSaved] = useState<Product[]>(displayOrderProducts ?? []);
  const [products, setProducts] = useState<Product[]>(displayOrderProducts ?? []);
  const [dragging, setDragging] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = !sameOrder(products, saved);

  // Don't lose a new order by leaving the page before saving it
  useEffect(() => {
    if (!changed) {
      return undefined;
    }
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  const moveTo = (uuid: string, to: number) => {
    setProducts((current) =>
      move(current, current.findIndex((p) => p.uuid === uuid), to)
    );
  };

  const save = async () => {
    setSaving(true);
    try {
      await axios.put(saveProductDisplayOrderApi, {
        products: products.map((p) => p.uuid)
      });
      setSaved(products);
      toast.success('Display order saved');
    } catch (e: any) {
      toast.error(
        e?.response?.data?.error?.message ?? 'The display order could not be saved'
      );
    } finally {
      setSaving(false);
    }
  };

  if (products.length === 0) {
    return (
      <Card>
        <Card.Session>
          There are no enabled, visible products to put in order.
        </Card.Session>
      </Card>
    );
  }

  return (
    <Card title="Products on the storefront">
      <Card.Session>
        <p className="text-textSubdued">
          Drag the products into the order the storefront should show them, then
          save. Disabled and not-visible products are not listed and keep their
          place. Saving numbers the products 10, 20, 30, … so you can still slot
          one in between with the display order on the product&apos;s own page.
        </p>
      </Card.Session>
      <Card.Session>
        <ol>
          {products.map((product, index) => {
            const soldOut = product.inventory?.stock === 0;
            return (
              <li
                key={product.uuid}
                draggable={!saving}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  // Firefox only starts a drag that carries data
                  e.dataTransfer.setData('text/plain', product.uuid);
                  setDragging(product.uuid);
                }}
                onDragOver={(e) => {
                  if (!dragging) {
                    return;
                  }
                  e.preventDefault();
                  if (dragging !== product.uuid) {
                    moveTo(dragging, index);
                  }
                }}
                onDrop={(e) => e.preventDefault()}
                onDragEnd={() => setDragging(null)}
                className={`flex items-center gap-4 border-b border-divider py-2 cursor-move select-none ${
                  dragging === product.uuid ? 'opacity-50' : ''
                }`}
              >
                <span className="text-textSubdued" aria-hidden="true">
                  ⠿
                </span>
                <span className="w-8 text-right text-textSubdued">{index + 1}</span>
                <span
                  className="border border-divider rounded flex justify-center items-center overflow-hidden"
                  style={{ width: '3rem', height: '3rem' }}
                >
                  {product.image?.thumb && (
                    <img src={product.image.thumb} alt="" draggable={false} />
                  )}
                </span>
                <span className="flex-grow">
                  <a href={product.editUrl} className="hover:underline" draggable={false}>
                    {product.name}
                  </a>
                  {soldOut && (
                    <span className="ml-2 text-warning">Sold out</span>
                  )}
                </span>
                <span className="flex gap-4">
                  <button
                    type="button"
                    className="text-interactive hover:underline disabled:text-textSubdued disabled:no-underline"
                    disabled={saving || index === 0}
                    onClick={() => moveTo(product.uuid, 0)}
                  >
                    To top
                  </button>
                  <button
                    type="button"
                    className="text-interactive hover:underline disabled:text-textSubdued disabled:no-underline"
                    disabled={saving || index === products.length - 1}
                    onClick={() => moveTo(product.uuid, products.length - 1)}
                  >
                    To bottom
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      </Card.Session>
      <Card.Session>
        <div className="flex justify-end gap-4">
          {changed && (
            <Button
              title="Discard changes"
              variant="secondary"
              onAction={() => setProducts(saved)}
            />
          )}
          <Button
            title="Save order"
            variant="primary"
            isLoading={saving}
            onAction={() => {
              if (changed) {
                save();
              }
            }}
          />
        </div>
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 20
};

export const query = `
  query Query {
    displayOrderProducts {
      uuid
      name
      image {
        thumb
      }
      inventory {
        stock
      }
      editUrl
    }
    saveProductDisplayOrderApi: url(routeId: "saveProductDisplayOrder")
  }
`;
